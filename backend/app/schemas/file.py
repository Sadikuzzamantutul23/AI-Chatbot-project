from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UploadedFileResponse(BaseModel):
    id: int
    filename: str
    content_type: str
    size_bytes: int
    is_generated: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class FileDownloadResponse(BaseModel):
    download_url: str
    expires_in: int
