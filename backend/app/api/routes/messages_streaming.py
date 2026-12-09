from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.message import Message
from app.schemas.message import MessageCreate
from .messages_common import generate_stream_events, get_user_conversation

from fastapi import APIRouter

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

    # 1. Save user message.
    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=data.content,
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
    }

    # 2. Load conversation history.
    history = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )

    messages = [
        {
            "role": message.role,
            "content": message.content,
        }
        for message in history
    ]

    # 3. Start asynchronous streaming.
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
            "X-Accel-Buffering": "no",
        },
    )

@router.post("/{message_id}/retry")
def retry_message_stream(
    conversation_id: int,
    message_id: int,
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
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User message not found.",
        )

    # Remove messages created after this user message.
    db.query(Message).filter(
        Message.conversation_id == conversation.id,
        Message.id > user_message.id,
    ).delete(synchronize_session=False)

    db.commit()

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
        {
            "role": message.role,
            "content": message.content,
        }
        for message in history
    ]

    user_message_data = {
        "id": user_message.id,
        "conversation_id": conversation.id,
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
            "X-Accel-Buffering": "no",
        },
    )
