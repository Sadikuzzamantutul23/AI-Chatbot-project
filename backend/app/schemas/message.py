
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class MessageAttachment(BaseModel):
    id: int
    filename: str
    content_type: str
    size_bytes: int
    is_generated: bool = False

    model_config = ConfigDict(from_attributes=True)


class MessageCreate(BaseModel):
    content: str = Field(
        min_length=1,
        max_length=10000,
    )
    attachment_ids: list[int] = Field(default_factory=list)
    provider: str = Field(default="auto", pattern="^(auto|gemini|groq|openrouter)$")
    model: str | None = Field(default=None, max_length=120)


class MessageResponse(BaseModel):
    id: int
    conversation_id: int
    role: str
    content: str
    created_at: datetime
    attachments: list[MessageAttachment] = Field(default_factory=list)
    provider_name: str | None = None
    model_name: str | None = None

    model_config = ConfigDict(from_attributes=True)


class MessagePairResponse(BaseModel):
    user_message: MessageResponse
    assistant_message: MessageResponse

class MessageUpdate(BaseModel):
    content: str = Field(
        min_length=1,
        max_length=10000,
    )
