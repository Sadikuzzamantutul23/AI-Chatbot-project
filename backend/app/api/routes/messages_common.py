
import asyncio
import json
import logging

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.ai_request import AIRequest
from app.models.conversation import Conversation
from app.models.message import Message
from app.models.user import User
from app.services.ai_service import ProviderFailure, generate_ai_response_stream_async
from app.services.file_service import store_generated_media, detach_replaced_generated_media
from app.services.provider_catalog import ProviderModel
from app.services import object_storage


def add_ai_request_record(
    db: Session,
    current_user: User,
    conversation: Conversation,
    *,
    succeeded: bool,
    usage: dict | None = None,
    error_message: str | None = None,
    provider_name: str | None = None,
    model_name: str | None = None,
) -> None:
    usage = usage or {}

    db.add(
        AIRequest(
            user_id=current_user.id,
            conversation_id=conversation.id,
            model_name=model_name or "unknown",
            provider_name=provider_name,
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


async def generate_stream_events(
    messages: list[dict],
    user_id: int,
    conversation_id: int,
    user_message_data: dict,
    candidates: list[ProviderModel],
    replace_assistant_message_id: int | None = None,
):
    """Generate and save an AI response using asynchronous streaming."""

    stream_db = SessionLocal()
    assistant_text = ""
    generated_media = []
    new_generated_files = []
    old_generated_keys = []
    actual_provider = None
    actual_model = None

    usage = {
        "prompt_tokens": None,
        "completion_tokens": None,
        "total_tokens": None,
    }

    try:
        ai_user = (
            stream_db.query(User)
            .filter(User.id == user_id)
            .first()
        )

        ai_conversation = (
            stream_db.query(Conversation)
            .filter(
                Conversation.id == conversation_id,
                Conversation.user_id == user_id,
            )
            .first()
        )

        if not ai_user or not ai_conversation:
            yield stream_event({
                "type": "error",
                "detail": "Conversation not found.",
            })
            return

        assistant_message = None

        if replace_assistant_message_id is not None:
            assistant_message = (
                stream_db.query(Message)
                .filter(
                    Message.id == replace_assistant_message_id,
                    Message.conversation_id == conversation_id,
                    Message.role == "assistant",
                )
                .first()
            )

            if not assistant_message:
                yield stream_event({
                    "type": "error",
                    "detail": "Assistant message to retry was not found.",
                })
                return

        yield stream_event({
            "type": "user_message",
            "message": user_message_data,
        })

        async for chunk in generate_ai_response_stream_async(messages, candidates):
            actual_provider, actual_model = chunk.provider, chunk.model
            if chunk.text:
                assistant_text += chunk.text

                yield stream_event({
                    "type": "chunk",
                    "text": chunk.text,
                })

            if chunk.usage:
                usage = chunk.usage
            generated_media.extend(chunk.media)

        if not assistant_text.strip() and not generated_media:
            raise ValueError("AI returned an empty response.")

        # Update the existing assistant message on retry.
        if assistant_message is not None:
            assistant_message.content = assistant_text
            old_generated_keys = detach_replaced_generated_media(stream_db, assistant_message)

        # Create a new assistant message for normal generation.
        else:
            assistant_message = Message(
                conversation_id=conversation_id,
                role="assistant",
                content=assistant_text,
            )
            stream_db.add(assistant_message)

        assistant_message.provider_name = actual_provider
        assistant_message.model_name = actual_model
        new_generated_files = store_generated_media(stream_db, ai_user, assistant_message, generated_media)

        add_ai_request_record(
            stream_db,
            ai_user,
            ai_conversation,
            succeeded=True,
            usage=usage,
            provider_name=actual_provider,
            model_name=actual_model,
        )

        stream_db.commit()
        stream_db.refresh(assistant_message)
        for storage_key in old_generated_keys:
            try:
                object_storage.delete_file(storage_key)
            except Exception:
                logging.warning("Could not delete a replaced generated object from storage")

        yield stream_event({
            "type": "done",
            "assistant_message": {
                "id": assistant_message.id,
                "conversation_id": assistant_message.conversation_id,
                "role": assistant_message.role,
                "content": assistant_message.content,
                "created_at": assistant_message.created_at.isoformat(),
                "provider_name": assistant_message.provider_name,
                "model_name": assistant_message.model_name,
                "attachments": [
                    {"id": item.id, "filename": item.filename, "content_type": item.content_type,
                     "size_bytes": item.size_bytes, "is_generated": item.is_generated}
                    for item in assistant_message.attachments
                ],
            },
        })

    except asyncio.CancelledError:
        stream_db.rollback()
        raise

    except ProviderFailure as error:
        stream_db.rollback()
        logging.warning("AI provider %s failed with status %s", error.provider, error.status_code)

        try:
            ai_user = (
                stream_db.query(User)
                .filter(User.id == user_id)
                .first()
            )

            ai_conversation = (
                stream_db.query(Conversation)
                .filter(
                    Conversation.id == conversation_id,
                    Conversation.user_id == user_id,
                )
                .first()
            )

            if ai_user and ai_conversation:
                add_ai_request_record(
                    stream_db,
                    ai_user,
                    ai_conversation,
                    succeeded=False,
                    error_message=error.detail,
                    provider_name=error.provider,
                )
                stream_db.commit()

        except Exception:
            stream_db.rollback()
            logging.exception(
                "Failed to save AI request error record"
            )

        yield stream_event({
            "type": "error",
            "detail": error.detail,
        })

    except HTTPException as error:
        stream_db.rollback()
        for item in new_generated_files:
            try:
                object_storage.delete_file(item.storage_key)
            except Exception:
                logging.warning("Could not clean up an uncommitted generated object")
        yield stream_event({"type": "error", "detail": str(error.detail)})

    except Exception:
        stream_db.rollback()
        for item in new_generated_files:
            try:
                object_storage.delete_file(item.storage_key)
            except Exception:
                logging.warning("Could not clean up an uncommitted generated object")
        logging.exception("AI streaming failed")

        yield stream_event({
            "type": "error",
            "detail": "AI response failed. Please try again.",
        })

    finally:
        stream_db.close()
