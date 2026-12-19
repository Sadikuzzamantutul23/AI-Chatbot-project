
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.message import Message
from app.services.file_service import prepare_ai_history
from app.services.provider_catalog import resolve_candidates
from .messages_common import generate_stream_events, get_user_conversation


router = APIRouter(
    prefix="/api/conversations/{conversation_id}/messages",
    tags=["Messages"],
)


@router.post("/{message_id}/retry")
def retry_message_stream(
    message_id: int,
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    user_message = (
        db.query(Message)
        .filter(
            Message.id == message_id,
            Message.conversation_id == conversation.id,
            Message.role == "user",
        )
        .first()
    )

    if not user_message:
        raise HTTPException(
            status_code=404,
            detail="User message not found.",
        )

    # Reject retry if a newer user message exists.
    later_user_message = (
        db.query(Message.id)
        .filter(
            Message.conversation_id == conversation.id,
            Message.role == "user",
            Message.id > user_message.id,
        )
        .first()
    )

    if later_user_message:
        raise HTTPException(
            status_code=409,
            detail="This message cannot be retried because a newer user message exists.",
        )

    # Find the existing assistant response, if available.
    existing_assistant_message = (
        db.query(Message)
        .filter(
            Message.conversation_id == conversation.id,
            Message.role == "assistant",
            Message.id > user_message.id,
        )
        .order_by(Message.id.asc())
        .first()
    )

    # Build AI history only up to the selected user message.
    history = (
        db.query(Message)
        .filter(
            Message.conversation_id == conversation.id,
            Message.id <= user_message.id,
        )
        .order_by(Message.id.asc())
        .all()
    )

    messages = prepare_ai_history(db, current_user, history)
    candidates = resolve_candidates(
        user_message.provider_name or "auto",
        user_message.model_name,
        user_message.content,
        user_message.attachments,
    )

    user_message_data = {
        "id": user_message.id,
        "conversation_id": user_message.conversation_id,
        "role": user_message.role,
        "content": user_message.content,
        "created_at": user_message.created_at.isoformat(),
        "attachments": [
            {
                "id": item.id,
                "filename": item.filename,
                "content_type": item.content_type,
                "size_bytes": item.size_bytes,
            }
            for item in user_message.attachments
        ],
    }

    return StreamingResponse(
        generate_stream_events(
            messages,
            current_user.id,
            conversation.id,
            user_message_data,
            candidates,
            replace_assistant_message_id=(
                existing_assistant_message.id
                if existing_assistant_message
                else None
            ),
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
