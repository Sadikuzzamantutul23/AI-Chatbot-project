
import os
from pathlib import Path

from dotenv import load_dotenv

env_path = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(env_path)

# JWT Configuration
SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
)

# Gemini Configuration
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash")
GEMINI_IMAGE_MODEL = os.getenv("GEMINI_IMAGE_MODEL")

# Additional provider configuration. Keys are only consumed server-side.
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
GROQ_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
GROQ_VISION_MODEL = os.getenv("GROQ_VISION_MODEL", "qwen/qwen3.8-27b")

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")
OPENROUTER_BASE_URL = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "openrouter/free")
OPENROUTER_IMAGE_MODEL = os.getenv("OPENROUTER_IMAGE_MODEL")
AI_PROVIDER_ORDER = os.getenv("AI_PROVIDER_ORDER", "gemini,groq,openrouter")

# Optional S3-compatible object storage configuration. Upload endpoints remain
# disabled until a private bucket is configured.
OBJECT_STORAGE_BUCKET = os.getenv("OBJECT_STORAGE_BUCKET")
OBJECT_STORAGE_REGION = os.getenv("OBJECT_STORAGE_REGION", "us-east-1")
OBJECT_STORAGE_ENDPOINT_URL = os.getenv("OBJECT_STORAGE_ENDPOINT_URL")
OBJECT_STORAGE_ACCESS_KEY_ID = os.getenv("OBJECT_STORAGE_ACCESS_KEY_ID")
OBJECT_STORAGE_SECRET_ACCESS_KEY = os.getenv("OBJECT_STORAGE_SECRET_ACCESS_KEY")
MAX_UPLOAD_SIZE_BYTES = int(os.getenv("MAX_UPLOAD_SIZE_MB", "20")) * 1024 * 1024
MAX_USER_STORAGE_BYTES = int(os.getenv("MAX_USER_STORAGE_MB", "1024")) * 1024 * 1024
MAX_AI_ATTACHMENTS = int(os.getenv("MAX_AI_ATTACHMENTS", "10"))
MAX_AI_REQUEST_ATTACHMENT_BYTES = int(os.getenv("MAX_AI_REQUEST_ATTACHMENT_MB", "40")) * 1024 * 1024

if not SECRET_KEY:
    raise RuntimeError("SECRET_KEY is missing from backend/.env")

if not GEMINI_MODEL:
    raise RuntimeError("GEMINI_MODEL is missing from backend/.env")
