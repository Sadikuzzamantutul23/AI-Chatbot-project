import io
from dataclasses import dataclass
from pathlib import PurePath

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader


MAX_PDF_PAGES = 1000
MAX_EXTRACTED_TEXT_CHARS = 500_000
MAX_IMAGE_PIXELS = 40_000_000
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
GENERATED_MIME_TYPES = {
    "image/gif", "image/jpeg", "image/png", "image/webp",
    "application/pdf", "text/csv", "text/markdown", "text/plain",
}


@dataclass
class GeneratedMedia:
    filename: str
    content_type: str
    data: bytes


def extract_document_text(filename: str, content_type: str, data: bytes) -> str:
    extension = PurePath(filename).suffix.lower()
    if content_type in {"text/plain", "text/markdown", "text/csv"}:
        extracted = data.decode("utf-8-sig", errors="replace")
    elif content_type == "application/pdf" or extension == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(data), strict=False)
            if reader.is_encrypted:
                raise HTTPException(status_code=422, detail=f"{filename} is password protected and cannot be read.")
            if len(reader.pages) > MAX_PDF_PAGES:
                raise HTTPException(status_code=413, detail=f"{filename} exceeds the {MAX_PDF_PAGES}-page processing limit.")
            extracted = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        except HTTPException:
            raise
        except Exception as error:
            raise HTTPException(status_code=422, detail=f"Could not extract readable text from {filename}.") from error
    else:
        raise HTTPException(status_code=422, detail=f"{filename} cannot be converted to text for this model.")

    if len(extracted) > MAX_EXTRACTED_TEXT_CHARS:
        raise HTTPException(status_code=413, detail=f"Extracted text from {filename} exceeds the processing limit.")
    return extracted


def normalize_image(data: bytes, filename: str) -> tuple[bytes, str]:
    """Convert supported image formats to a provider-portable JPEG payload."""
    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail=f"{filename} has too many pixels to process safely.")
            source.seek(0)
            image = ImageOps.exif_transpose(source).convert("RGB")
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=88, optimize=True)
            return output.getvalue(), "image/jpeg"
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=422, detail=f"Could not decode image {filename}.") from error
