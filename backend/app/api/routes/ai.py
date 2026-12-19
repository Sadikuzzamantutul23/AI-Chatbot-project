from fastapi import APIRouter, Depends

from app.dependencies import get_current_user
from app.models.user import User
from app.services.provider_catalog import public_catalog


router = APIRouter(prefix="/api/ai", tags=["AI"])


@router.get("/models")
def get_model_catalog(current_user: User = Depends(get_current_user)):
    """Return provider/model capabilities, never credentials."""
    return public_catalog()
