from functools import lru_cache
from typing import BinaryIO
from botocore.config import Config

from app.core.config import (
    OBJECT_STORAGE_ACCESS_KEY_ID,
    OBJECT_STORAGE_BUCKET,
    OBJECT_STORAGE_ENDPOINT_URL,
    OBJECT_STORAGE_REGION,
    OBJECT_STORAGE_SECRET_ACCESS_KEY,
)


class ObjectStorageNotConfigured(RuntimeError):
    pass


def _storage_settings() -> str:
    if not OBJECT_STORAGE_BUCKET:
        raise ObjectStorageNotConfigured(
            "Object storage is not configured on the server."
        )
    return OBJECT_STORAGE_BUCKET


@lru_cache(maxsize=1)
def _client():
    try:
        import boto3
    except ImportError as error:
        raise ObjectStorageNotConfigured(
            "The server object storage dependency is not installed."
        ) from error

    if bool(OBJECT_STORAGE_ACCESS_KEY_ID) != bool(OBJECT_STORAGE_SECRET_ACCESS_KEY):
        raise ObjectStorageNotConfigured(
            "Configure both object storage access keys or use a runtime identity."
        )

    options = {
        "service_name": "s3",
        "region_name": OBJECT_STORAGE_REGION,
        "endpoint_url": OBJECT_STORAGE_ENDPOINT_URL or None,
    }
    if OBJECT_STORAGE_ACCESS_KEY_ID and OBJECT_STORAGE_SECRET_ACCESS_KEY:
        options["aws_access_key_id"] = OBJECT_STORAGE_ACCESS_KEY_ID
        options["aws_secret_access_key"] = OBJECT_STORAGE_SECRET_ACCESS_KEY
    return boto3.client(config=Config(
    signature_version="s3v4",
    s3={"addressing_style": "path"},
), **options)


def put_file(key: str, body: BinaryIO, content_type: str) -> None:
    bucket = _storage_settings()
    body.seek(0)
    _client().upload_fileobj(
        body,
        bucket,
        key,
        ExtraArgs={"ContentType": content_type},
    )


def get_file(key: str):
    bucket = _storage_settings()
    return _client().get_object(Bucket=bucket, Key=key)["Body"]


def delete_file(key: str) -> None:
    bucket = _storage_settings()
    _client().delete_object(Bucket=bucket, Key=key)
