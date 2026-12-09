from fastapi import APIRouter

from .messages_crud import router as crud_router
from .messages_streaming import router as streaming_router
from .messages_editing import router as editing_router
from .messages_retry import router as retry_router

router = APIRouter()
router.include_router(crud_router)
router.include_router(streaming_router)
router.include_router(editing_router)
router.include_router(retry_router)
