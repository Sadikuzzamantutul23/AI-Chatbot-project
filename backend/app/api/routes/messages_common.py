import asyncio
import json
import logging

from fastapi import HTTPException
from google.genai.errors import APIError
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.ai_request import AIRequest
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.user import User
from app.services.ai_service import generate_ai_response_stream_async
from app.core.config import GEMINI_MODEL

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
