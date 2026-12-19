from urllib.parse import quote

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.dependencies import get_current_user, get_db
from app.models.user import User
from app.schemas.file import UploadedFileResponse
from app.services.file_service import (
    create_user_file,
    delete_user_file,
    list_user_files,
    open_user_file,
)


router = APIRouter(prefix="/api/files", tags=["Files"])


@router.get("", response_model=list[UploadedFileResponse])
def get_files(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return list_user_files(db, current_user)


@router.post("", response_model=UploadedFileResponse, status_code=201)
def upload_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return create_user_file(db, current_user, file)


@router.get("/{file_id}/download")
def download_file(
    file_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stored_file, body = open_user_file(db, current_user, file_id)

    def stream_body():
        try:
            yield from body.iter_chunks(chunk_size=64 * 1024)
        finally:
            body.close()

    return StreamingResponse(
        stream_body(),
        media_type=stored_file.content_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(stored_file.filename)}",
            "Content-Length": str(stored_file.size_bytes),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.delete("/{file_id}", status_code=204)
def remove_file(
    file_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    delete_user_file(db, current_user, file_id)
