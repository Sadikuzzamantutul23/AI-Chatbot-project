
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.message import Message
from app.schemas.message import MessageCreate
from .messages_common import generate_stream_events, get_user_conversation
from app.services.file_service import get_user_files_for_message, prepare_ai_history
from app.services.provider_catalog import resolve_candidates


router = APIRouter(
    prefix="/api/conversations/{conversation_id}/messages",
    tags=["Messages"],
)


@router.post("/stream")
def create_message_stream(
    conversation_id: int,
    data: MessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    attachments = get_user_files_for_message(
        db,
        current_user,
        data.attachment_ids,
    )
    candidates = resolve_candidates(data.provider, data.model, data.content, attachments)

    # 1. Save user message.
    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=data.content,
        attachments=attachments,
        provider_name=data.provider,
        model_name=data.model,
    )

    db.add(user_message)
    db.commit()
    db.refresh(user_message)

    user_message_data = {
        "id": user_message.id,
        "conversation_id": conversation.id,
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
        "provider_name": user_message.provider_name,
        "model_name": user_message.model_name,
    }

    # 2. Load conversation history.
    history = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )

    messages = prepare_ai_history(db, current_user, history)

    # 3. Start asynchronous streaming.
    return StreamingResponse(
        generate_stream_events(
            messages,
            current_user.id,
            conversation.id,
            user_message_data,
            candidates,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
