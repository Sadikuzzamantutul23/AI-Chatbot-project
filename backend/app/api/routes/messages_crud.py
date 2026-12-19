from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.conversation import Conversation
from app.models.message import Message
from app.schemas.message import MessageResponse
from app.services.ai_service import generate_ai_response_with_usage
from app.services.file_service import prepare_ai_history
from app.services.file_service import store_generated_media, detach_replaced_generated_media
from app.services import object_storage
from app.services.provider_catalog import resolve_candidates
from .messages_common import add_ai_request_record, get_user_conversation

from fastapi import APIRouter

router = APIRouter(
    prefix="/api/conversations/{conversation_id}/messages",
    tags=["Messages"],
)

@router.post(
    "/regenerate",
    response_model=MessageResponse,
)
async def regenerate_last_response(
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
    user_prompt = next((item for item in reversed(history[:-1]) if item.role == "user"), None)
    if user_prompt is None:
        raise HTTPException(status_code=409, detail="There is no user message to regenerate.")

    prompt_history = prepare_ai_history(db, current_user, history[:-1])
    preferred_provider = user_prompt.provider_name
    if not preferred_provider:
        preferred_provider = assistant_message.provider_name or "auto"
    preferred_model = user_prompt.model_name if preferred_provider != "auto" else None
    if user_prompt.provider_name is None:
        preferred_model = assistant_message.model_name
    candidates = resolve_candidates(
        preferred_provider,
        preferred_model,
        user_prompt.content,
        user_prompt.attachments,
    )

    new_generated_files = []
    old_generated_keys = []
    try:
        assistant_text, usage, provider_name, model_name, generated_media = await generate_ai_response_with_usage(
            prompt_history, candidates
        )

        assistant_message.content = assistant_text
        assistant_message.provider_name = provider_name
        assistant_message.model_name = model_name
        old_generated_keys = detach_replaced_generated_media(db, assistant_message)
        new_generated_files = store_generated_media(db, current_user, assistant_message, generated_media)
        add_ai_request_record(
            db,
            current_user,
            conversation,
            succeeded=True,
            usage=usage,
            provider_name=provider_name,
            model_name=model_name,
        )
        conversation.updated_at = func.now()
        db.commit()
        db.refresh(assistant_message)

    except Exception as error:
        db.rollback()
        for item in new_generated_files:
            try:
                object_storage.delete_file(item.storage_key)
            except Exception:
                pass
        add_ai_request_record(
            db,
            current_user,
            conversation,
            succeeded=False,
            error_message=f"{type(error).__name__}: AI service failure",
            provider_name=getattr(error, "provider", None),
        )
        db.commit()
        if isinstance(error, HTTPException):
            raise error
        raise HTTPException(status_code=502, detail="AI service request failed.") from error

    for storage_key in old_generated_keys:
        try:
            object_storage.delete_file(storage_key)
        except Exception:
            pass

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
