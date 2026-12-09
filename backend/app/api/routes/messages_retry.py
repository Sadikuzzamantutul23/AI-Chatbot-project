from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.message import Message
from .messages_common import generate_stream_events, get_user_conversation

from fastapi import APIRouter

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
        db,
        conversation_id,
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

    later_message = (
        db.query(Message.id)
        .filter(
            Message.conversation_id == conversation.id,
            Message.id > user_message.id,
        )
        .first()
    )

    if later_message:
        raise HTTPException(
            status_code=409,
            detail="This message cannot be retried because newer messages exist.",
        )

    history = (
        db.query(Message)
        .filter(
            Message.conversation_id == conversation.id,
            Message.id <= user_message.id,
        )
        .order_by(Message.id.asc())
        .all()
    )

    messages = [
        {"role": message.role, "content": message.content}
        for message in history
    ]

    user_message_data = {
        "id": user_message.id,
        "conversation_id": user_message.conversation_id,
        "role": user_message.role,
        "content": user_message.content,
        "created_at": user_message.created_at.isoformat(),
    }

    return StreamingResponse(
        generate_stream_events(
            messages,
            current_user.id,
            conversation.id,
            user_message_data,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
