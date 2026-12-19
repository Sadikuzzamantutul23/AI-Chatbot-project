from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.message import Message
from app.models.conversation import Conversation
from app.schemas.message import MessageUpdate
from .messages_common import generate_stream_events, get_user_conversation
from app.services.file_service import prepare_ai_history
from app.services.provider_catalog import resolve_candidates

from fastapi import APIRouter

router = APIRouter(
    prefix="/api/conversations/{conversation_id}/messages",
    tags=["Messages"],
)

@router.patch("/{message_id}")
def edit_user_message(
    conversation_id: int,
    message_id: int,
    data: MessageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    # 1. Find the message.
    message = (
        db.query(Message)
        .filter(
            Message.id == message_id,
            Message.conversation_id == conversation.id,
        )
        .first()
    )

    if not message:
        raise HTTPException(
            status_code=404,
            detail="Message not found.",
        )

    # 2. Only user messages can be edited.
    if message.role != "user":
        raise HTTPException(
            status_code=403,
            detail="Only user messages can be edited.",
        )

    # 3. Update message content.
    edited_content = data.content.strip()

    if not edited_content:
        raise HTTPException(
            status_code=422,
            detail="Message cannot be empty.",
        )

    message.content = edited_content

    # 4. Delete messages after the edited message.
    db.query(Message).filter(
        Message.conversation_id == conversation.id,
        Message.id > message.id,
    ).delete(synchronize_session=False)

    # 5. Update conversation timestamp.
    conversation.updated_at = func.now()

    db.commit()
    db.refresh(message)

    return message

@router.post("/{message_id}/edit-stream")
def edit_message_stream(
    conversation_id: int,
    message_id: int,
    data: MessageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    # 1. Find the message.
    message = (
        db.query(Message)
        .filter(
            Message.id == message_id,
            Message.conversation_id == conversation.id,
        )
        .first()
    )

    if not message:
        raise HTTPException(
            status_code=404,
            detail="Message not found.",
        )

    if message.role != "user":
        raise HTTPException(
            status_code=403,
            detail="Only user messages can be edited.",
        )

    # 2. Validate edited content.
    edited_content = data.content.strip()

    if not edited_content:
        raise HTTPException(
            status_code=422,
            detail="Message cannot be empty.",
        )

    # 3. Update user message.
    message.content = edited_content

    # 4. Delete messages after edited message.
    db.query(Message).filter(
        Message.conversation_id == conversation.id,
        Message.id > message.id,
    ).delete(synchronize_session=False)

    conversation.updated_at = func.now()

    candidates = resolve_candidates(
        message.provider_name or "auto",
        message.model_name,
        edited_content,
        message.attachments,
    )

    db.commit()
    db.refresh(message)

    user_message_data = {
        "id": message.id,
        "conversation_id": conversation.id,
        "role": message.role,
        "content": message.content,
        "created_at": message.created_at.isoformat(),
        "attachments": [
            {
                "id": item.id,
                "filename": item.filename,
                "content_type": item.content_type,
                "size_bytes": item.size_bytes,
            }
            for item in message.attachments
        ],
        "provider_name": message.provider_name,
        "model_name": message.model_name,
    }

    # 5. Build history up to edited message.
    history = (
        db.query(Message)
        .filter(
            Message.conversation_id == conversation.id,
            Message.id <= message.id,
        )
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )

    messages = prepare_ai_history(db, current_user, history)

    # 6. Start asynchronous streaming.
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
