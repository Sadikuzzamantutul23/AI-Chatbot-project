import re
from io import BytesIO
from pathlib import PurePath
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import MAX_UPLOAD_SIZE_BYTES, MAX_USER_STORAGE_BYTES
from app.models.uploaded_file import UploadedFile
from app.models.user import User
from app.services import object_storage
from app.services.file_processing import GeneratedMedia, GENERATED_MIME_TYPES


ALLOWED_CONTENT_TYPES = {
    ".csv": "text/csv",
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".md": "text/markdown",
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".txt": "text/plain",
    ".webp": "image/webp",
}
CONTENT_TYPE_ALIASES = {
    ".csv": {"text/csv", "text/plain", "application/vnd.ms-excel"},
    ".md": {"text/markdown", "text/plain"},
}


def validate_upload(upload: UploadFile) -> tuple[str, str, int]:
    filename = PurePath(upload.filename or "").name.strip()
    extension = PurePath(filename).suffix.lower()
    content_type = ALLOWED_CONTENT_TYPES.get(extension)
    if not filename or not content_type:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a PDF, text, Markdown, CSV, or supported image file.",
        )

    supplied_type = (upload.content_type or "application/octet-stream").lower()
    accepted_types = CONTENT_TYPE_ALIASES.get(extension, {content_type})
    if supplied_type not in accepted_types and supplied_type != "application/octet-stream":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The file type does not match its extension.",
        )

    try:
        upload.file.seek(0, 2)
        size_bytes = upload.file.tell()
        upload.file.seek(0)
    except (OSError, AttributeError):
        size_bytes = upload.size or 0

    if size_bytes <= 0:
        raise HTTPException(status_code=400, detail="The file is empty.")
    if size_bytes > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Files must be {MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB or smaller.",
        )

    upload.file.seek(0)
    signature = upload.file.read(16)
    upload.file.seek(0)
    signatures = {
        ".pdf": lambda data: data.startswith(b"%PDF-"),
        ".png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
        ".jpg": lambda data: data.startswith(b"\xff\xd8\xff"),
        ".jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
        ".gif": lambda data: data.startswith((b"GIF87a", b"GIF89a")),
        ".webp": lambda data: data.startswith(b"RIFF") and data[8:12] == b"WEBP",
    }
    if extension in signatures and not signatures[extension](signature):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The uploaded file content is invalid for its type.",
        )
    if extension in {".txt", ".md", ".csv"} and b"\x00" in signature:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The uploaded text file contains invalid binary data.",
        )

    filename = re.sub(r"[\x00-\x1f\x7f]", "", filename)[:255]
    if not filename:
        raise HTTPException(status_code=400, detail="The file name is invalid.")
    return filename, content_type, size_bytes


def create_user_file(db: Session, current_user: User, upload: UploadFile) -> UploadedFile:
    filename, content_type, size_bytes = validate_upload(upload)

    # Serialize uploads by account so concurrent requests cannot exceed the cap.
    locked_user = (
        db.query(User)
        .filter(User.id == current_user.id)
        .with_for_update()
        .first()
    )
    if not locked_user:
        raise HTTPException(status_code=404, detail="User not found.")

    stored_bytes = (
        db.query(func.coalesce(func.sum(UploadedFile.size_bytes), 0))
        .filter(UploadedFile.user_id == current_user.id)
        .scalar() or 0
    )
    if stored_bytes + size_bytes > MAX_USER_STORAGE_BYTES:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Your account storage limit is {MAX_USER_STORAGE_BYTES // (1024 * 1024)} MB. Delete files to free space before uploading more.",
        )

    key = f"users/{current_user.id}/{uuid4().hex}{PurePath(filename).suffix.lower()}"

    try:
        object_storage.put_file(key, upload.file, content_type)
    except object_storage.ObjectStorageNotConfigured as error:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception as error:
        db.rollback()
        raise HTTPException(
            status_code=502,
            detail="The file could not be stored. Please try again.",
        ) from error

    stored_file = UploadedFile(
        user_id=current_user.id,
        filename=filename,
        content_type=content_type,
        size_bytes=size_bytes,
        storage_key=key,
    )
    try:
        db.add(stored_file)
        db.commit()
        db.refresh(stored_file)
    except Exception:
        db.rollback()
        try:
            object_storage.delete_file(key)
        except Exception:
            pass
        raise
    return stored_file


def list_user_files(db: Session, current_user: User) -> list[UploadedFile]:
    return (
        db.query(UploadedFile)
        .filter(UploadedFile.user_id == current_user.id)
        .order_by(UploadedFile.created_at.desc(), UploadedFile.id.desc())
        .all()
    )


def get_user_file(db: Session, current_user: User, file_id: int) -> UploadedFile:
    stored_file = (
        db.query(UploadedFile)
        .filter(
            UploadedFile.id == file_id,
            UploadedFile.user_id == current_user.id,
        )
        .first()
    )
    if not stored_file:
        raise HTTPException(status_code=404, detail="File not found.")
    return stored_file


def get_user_files_for_message(
    db: Session,
    current_user: User,
    file_ids: list[int],
) -> list[UploadedFile]:
    if not file_ids:
        return []
    if len(set(file_ids)) != len(file_ids):
        raise HTTPException(status_code=422, detail="Invalid file attachments.")
    files = (
        db.query(UploadedFile)
        .filter(
            UploadedFile.user_id == current_user.id,
            UploadedFile.id.in_(file_ids),
        )
        .all()
    )
    if len(files) != len(file_ids):
        raise HTTPException(status_code=404, detail="One or more files were not found.")
    return files


def prepare_ai_history(db: Session, current_user: User, history: list) -> list[dict]:
    """Load message attachments from private object storage for Gemini input."""
    prepared = []
    for message in history:
        attachments = []
        for attachment in message.attachments:
            if attachment.user_id != current_user.id:
                raise HTTPException(status_code=404, detail="File not found.")
            if attachment.is_generated and message.role == "assistant":
                continue

            try:
                stored_file, body = open_user_file(db, current_user, attachment.id)
                try:
                    file_content = body.read()
                finally:
                    body.close()
            except HTTPException:
                raise
            except Exception as error:
                raise HTTPException(
                    status_code=502,
                    detail="An attached file could not be retrieved from private storage.",
                ) from error

            attachments.append({
                "filename": stored_file.filename,
                "content_type": stored_file.content_type,
                "data": file_content,
            })

        prepared.append({
            "role": message.role,
            "content": message.content,
            "attachments": attachments,
        })

    return prepared


def delete_user_file(db: Session, current_user: User, file_id: int) -> None:
    stored_file = get_user_file(db, current_user, file_id)
    try:
        object_storage.delete_file(stored_file.storage_key)
    except object_storage.ObjectStorageNotConfigured as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail="The file could not be deleted from storage.",
        ) from error
    db.delete(stored_file)
    db.commit()


def open_user_file(db: Session, current_user: User, file_id: int):
    stored_file = get_user_file(db, current_user, file_id)
    try:
        return stored_file, object_storage.get_file(stored_file.storage_key)
    except object_storage.ObjectStorageNotConfigured as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(status_code=502, detail="The file could not be opened.") from error


def store_generated_media(
    db: Session,
    current_user: User,
    assistant_message,
    media_items: list[GeneratedMedia],
) -> list[UploadedFile]:
    """Persist model output in the same private object store as user uploads."""
    if not media_items:
        return []

    keys: list[str] = []
    saved: list[UploadedFile] = []
    try:
        used_bytes = db.query(func.coalesce(func.sum(UploadedFile.size_bytes), 0)).filter(
            UploadedFile.user_id == current_user.id
        ).scalar() or 0
        for media in media_items:
            if media.content_type not in GENERATED_MIME_TYPES or not media.data:
                raise HTTPException(status_code=422, detail="The AI returned an unsupported media file.")
            if len(media.data) > MAX_UPLOAD_SIZE_BYTES:
                raise HTTPException(status_code=413, detail="The generated image is larger than the per-file limit.")
            if used_bytes + len(media.data) > MAX_USER_STORAGE_BYTES:
                raise HTTPException(status_code=409, detail="Your account storage limit was reached. Delete files to free space.")
            key = f"users/{current_user.id}/generated/{uuid4().hex}{PurePath(media.filename).suffix.lower()}"
            object_storage.put_file(key, BytesIO(media.data), media.content_type)
            keys.append(key)
            stored = UploadedFile(
                user_id=current_user.id,
                filename=media.filename[:255],
                content_type=media.content_type,
                size_bytes=len(media.data),
                storage_key=key,
                is_generated=True,
            )
            db.add(stored)
            db.flush()
            assistant_message.attachments.append(stored)
            saved.append(stored)
            used_bytes += len(media.data)
        return saved
    except Exception:
        for key in keys:
            try:
                object_storage.delete_file(key)
            except Exception:
                pass
        raise


def detach_replaced_generated_media(db: Session, assistant_message) -> list[str]:
    """Remove stale output links while preserving files reused by another message."""
    storage_keys = []
    for stored_file in list(assistant_message.attachments):
        if not stored_file.is_generated:
            continue
        is_reused = any(message.id != assistant_message.id for message in stored_file.messages)
        assistant_message.attachments.remove(stored_file)
        if not is_reused:
            storage_keys.append(stored_file.storage_key)
            db.delete(stored_file)
    return storage_keys
