import logging

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from sqlalchemy import func
from sqlalchemy.orm import Session
from google.genai.errors import APIError

from app.dependencies import get_db, get_current_user
from app.models.user import User
from app.models.conversation import Conversation
from app.models.message import Message
from app.schemas.message import MessageResponse
from app.services.ai_service import generate_ai_response_with_usage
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
