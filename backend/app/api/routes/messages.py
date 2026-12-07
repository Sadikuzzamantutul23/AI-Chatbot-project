
import logging
import json
import asyncio

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse, Response

from sqlalchemy.orm import Session
from sqlalchemy import func

from google.genai.errors import APIError

from app.database import SessionLocal
from app.dependencies import get_db, get_current_user

from app.models.user import User
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.ai_request import AIRequest

from app.schemas.message import (
    MessageCreate,
    MessageUpdate,
    MessageResponse,
    MessagePairResponse,
)

from app.services.ai_service import (
    generate_ai_response_stream_async,
    generate_ai_response_with_usage,
)

from app.core.config import GEMINI_MODEL


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/conversations/{conversation_id}/messages",
    tags=["Messages"],
)


def add_ai_request_record(
    db: Session,
    current_user: User,
    conversation: Conversation,
    *,
    succeeded: bool,
    usage: dict | None = None,
    error_message: str | None = None,
) -> None:
    usage = usage or {}

    db.add(
        AIRequest(
            user_id=current_user.id,
            conversation_id=conversation.id,
            model_name=GEMINI_MODEL,
            status="success" if succeeded else "failed",
            prompt_tokens=usage.get("prompt_tokens"),
            completion_tokens=usage.get("completion_tokens"),
            total_tokens=usage.get("total_tokens"),
            error_message=error_message[:500] if error_message else None,
        )
    )


def get_user_conversation(
    conversation_id: int,
    db: Session,
    current_user: User,
):
    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found",
        )

    return conversation


def stream_event(data: dict) -> str:
    """Format data as a Server-Sent Event."""
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"



    # 5. Return both messages.
    return {
        "user_message": user_message,
        "assistant_message": assistant_message,
    }


async def generate_stream_events(
    messages: list[dict],
    user_id: int,
    conversation_id: int,
    user_message_data: dict,
):
    """Generate and save an AI response using asynchronous streaming."""

    stream_db = SessionLocal()
    assistant_text = ""
    usage = {
        "prompt_tokens": None,
        "completion_tokens": None,
        "total_tokens": None,
    }

    try:
        ai_user = stream_db.query(User).filter(
            User.id == user_id
        ).first()

        ai_conversation = stream_db.query(Conversation).filter(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        ).first()

        if not ai_user or not ai_conversation:
            yield stream_event({
                "type": "error",
                "detail": "Conversation not found.",
            })
            return

        yield stream_event({
            "type": "user_message",
            "message": user_message_data,
        })

        async for chunk in generate_ai_response_stream_async(messages):
            if chunk.text:
                assistant_text += chunk.text

                yield stream_event({
                    "type": "chunk",
                    "text": chunk.text,
                })

            metadata = getattr(chunk, "usage_metadata", None)

            if metadata:
                usage = {
                    "prompt_tokens": getattr(
                        metadata, "prompt_token_count", None
                    ),
                    "completion_tokens": getattr(
                        metadata, "candidates_token_count", None
                    ),
                    "total_tokens": getattr(
                        metadata, "total_token_count", None
                    ),
                }

        if not assistant_text.strip():
            raise ValueError("AI returned an empty response.")

        assistant_message = Message(
            conversation_id=conversation_id,
            role="assistant",
            content=assistant_text,
        )

        stream_db.add(assistant_message)

        add_ai_request_record(
            stream_db,
            ai_user,
            ai_conversation,
            succeeded=True,
            usage=usage,
        )

        stream_db.commit()
        stream_db.refresh(assistant_message)

        yield stream_event({
            "type": "done",
            "assistant_message": {
                "id": assistant_message.id,
                "conversation_id": assistant_message.conversation_id,
                "role": assistant_message.role,
                "content": assistant_message.content,
                "created_at": assistant_message.created_at.isoformat(),
            },
        })

    except asyncio.CancelledError:
        stream_db.rollback()
        raise

    except APIError as error:
        stream_db.rollback()
        logging.exception("Gemini streaming API error")

        try:
            ai_user = stream_db.query(User).filter(
                User.id == user_id
            ).first()

            ai_conversation = stream_db.query(Conversation).filter(
                Conversation.id == conversation_id,
                Conversation.user_id == user_id,
            ).first()

            if ai_user and ai_conversation:
                add_ai_request_record(
                    stream_db,
                    ai_user,
                    ai_conversation,
                    succeeded=False,
                    error_message=str(error),
                )
                stream_db.commit()
        except Exception:
            stream_db.rollback()
            logging.exception("Failed to save AI request error record")

        yield stream_event({
            "type": "error",
            "detail": "AI service request failed. Please try again.",
        })

    except Exception:
        stream_db.rollback()
        logging.exception("AI streaming failed")

        yield stream_event({
            "type": "error",
            "detail": "AI response failed. Please try again.",
        })

    finally:
        stream_db.close()


@router.post(
    "/regenerate",
    response_model=MessageResponse,
)
def regenerate_last_response(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    history = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )

    if not history or history[-1].role != "assistant":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="There is no assistant response to regenerate.",
        )

    assistant_message = history[-1]

    prompt_history = [
        {
            "role": message.role,
            "content": message.content,
        }
        for message in history[:-1]
    ]

    try:
        assistant_text, usage = generate_ai_response_with_usage(
            prompt_history
        )

        assistant_message.content = assistant_text

    except APIError as error:
        logger.exception("Gemini API request failed during regeneration")

        db.rollback()

        add_ai_request_record(
            db,
            current_user,
            conversation,
            succeeded=False,
            error_message=f"Gemini API error {error.code}",
        )
        db.commit()

        if error.code == 503:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="AI service is temporarily unavailable. Please try again later.",
            )

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI service request failed.",
        )

    except Exception as error:
        logger.exception("Unexpected AI service failure during regeneration")

        db.rollback()

        add_ai_request_record(
            db,
            current_user,
            conversation,
            succeeded=False,
            error_message=f"{type(error).__name__}: AI service failure",
        )
        db.commit()

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI service request failed.",
        )

    add_ai_request_record(
        db,
        current_user,
        conversation,
        succeeded=True,
        usage=usage,
    )

    conversation.updated_at = func.now()

    db.commit()
    db.refresh(assistant_message)

    return assistant_message


@router.get(
    "",
    response_model=list[MessageResponse],
)
def get_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    messages = (
        db.query(Message)
        .filter(Message.conversation_id == conversation.id)
        .order_by(
            Message.created_at.asc(),
            Message.id.asc(),
        )
        .all()
    )

    return messages
# add delete message endpoint
  
@router.delete(
    "/{message_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
def delete_message(
    conversation_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # 1. Verify conversation ownership.
    conversation = get_user_conversation(
        conversation_id,
        db,
        current_user,
    )

    # 2. Find the requested message.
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
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message not found.",
        )

    # 3. Delete the message.
    db.delete(message)

    # 4. Update conversation timestamp.
    conversation.updated_at = func.now()

    # 5. Save changes.
    db.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)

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
    
# Massage retry endpoint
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

    db.commit()
    db.refresh(message)

    user_message_data = {
        "id": message.id,
        "conversation_id": conversation.id,
        "role": message.role,
        "content": message.content,
        "created_at": message.created_at.isoformat(),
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

    messages = [
        {
            "role": item.role,
            "content": item.content,
        }
        for item in history
    ]

    # 6. Start asynchronous streaming.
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
