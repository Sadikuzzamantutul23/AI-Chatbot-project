from dataclasses import asdict, dataclass

from fastapi import HTTPException, status

from app.core.config import (
    AI_PROVIDER_ORDER,
    GEMINI_API_KEY,
    GEMINI_IMAGE_MODEL,
    GEMINI_MODEL,
    GROQ_API_KEY,
    GROQ_MODEL,
    GROQ_VISION_MODEL,
    MAX_AI_ATTACHMENTS,
    MAX_AI_REQUEST_ATTACHMENT_BYTES,
    MAX_UPLOAD_SIZE_BYTES,
    OPENROUTER_API_KEY,
    OPENROUTER_IMAGE_MODEL,
    OPENROUTER_MODEL,
)


FREE_GEMINI_MODELS = {"gemini-3.5-flash-lite"}
FREE_GROQ_MODELS = {"qwen/qwen3.8-27b"}


@dataclass(frozen=True)
class ProviderModel:
    provider: str
    model: str
    label: str
    available: bool
    free_tier: bool
    accepts_images: bool
    image_mimes: tuple[str, ...]
    max_images: int
    max_attachments: int
    max_file_bytes: int
    max_total_bytes: int
    generates_images: bool = False

    def public(self) -> dict:
        value = asdict(self)
        value["image_mimes"] = list(self.image_mimes)
        value["capabilities"] = {
            "text": True,
            "images": self.accepts_images,
            "documents": True,
            "image_output": self.generates_images,
            "max_attachments": self.max_attachments,
            "max_images": self.max_images,
            "max_file_bytes": self.max_file_bytes,
            "max_total_bytes": self.max_total_bytes,
            "image_mimes": list(self.image_mimes),
        }
        return value


def _model(
    provider: str,
    model: str,
    label: str,
    available: bool,
    *,
    free_tier: bool = True,
    accepts_images: bool = False,
    image_mimes: tuple[str, ...] = (),
    max_images: int = 0,
    total_bytes: int = MAX_AI_REQUEST_ATTACHMENT_BYTES,
    generates_images: bool = False,
) -> ProviderModel:
    return ProviderModel(
        provider=provider,
        model=model,
        label=label,
        available=available,
        free_tier=free_tier,
        accepts_images=accepts_images,
        image_mimes=image_mimes,
        max_images=max_images,
        max_attachments=MAX_AI_ATTACHMENTS,
        max_file_bytes=MAX_UPLOAD_SIZE_BYTES,
        max_total_bytes=total_bytes,
        generates_images=generates_images,
    )


def configured_models() -> list[ProviderModel]:
    groq_is_vision = GROQ_MODEL == GROQ_VISION_MODEL
    models = [
        _model("gemini", GEMINI_MODEL, f"Gemini · {GEMINI_MODEL}", bool(GEMINI_API_KEY),
               free_tier=GEMINI_MODEL in FREE_GEMINI_MODELS, accepts_images=True,
               image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp"), max_images=MAX_AI_ATTACHMENTS),
        _model("groq", GROQ_MODEL, f"Groq · {GROQ_MODEL}", bool(GROQ_API_KEY),
               free_tier=GROQ_MODEL in FREE_GROQ_MODELS,
               accepts_images=groq_is_vision,
               image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp") if groq_is_vision else (),
               max_images=3 if groq_is_vision else 0,
               total_bytes=min(MAX_AI_REQUEST_ATTACHMENT_BYTES, 20 * 1024 * 1024) if groq_is_vision else MAX_AI_REQUEST_ATTACHMENT_BYTES),
    ]
    if not groq_is_vision:
        models.append(_model(
            "groq", GROQ_VISION_MODEL, f"Groq Vision · {GROQ_VISION_MODEL}", bool(GROQ_API_KEY),
            free_tier=GROQ_VISION_MODEL in FREE_GROQ_MODELS,
            accepts_images=True,
            image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp"), max_images=3,
            total_bytes=min(MAX_AI_REQUEST_ATTACHMENT_BYTES, 20 * 1024 * 1024),
        ))

    if GEMINI_IMAGE_MODEL:
        models.append(_model(
            "gemini", GEMINI_IMAGE_MODEL, f"Gemini Image · {GEMINI_IMAGE_MODEL}", bool(GEMINI_API_KEY),
            free_tier=False,
            accepts_images=True,
            image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp"),
            max_images=MAX_AI_ATTACHMENTS,
            generates_images=True,
        ))

    # Never route OpenRouter to a paid model. The free router and explicit :free
    # model IDs are the only models exposed or accepted by this application.
    openrouter_model = OPENROUTER_MODEL.strip()
    if openrouter_model == "openrouter/free" or openrouter_model.endswith(":free"):
        openrouter_is_router = openrouter_model == "openrouter/free"
        models.append(_model(
            "openrouter", openrouter_model, f"OpenRouter Free · {openrouter_model}",
            bool(OPENROUTER_API_KEY), accepts_images=openrouter_is_router,
            image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp"),
            max_images=3 if openrouter_is_router else 0,
        ))

    if OPENROUTER_IMAGE_MODEL and OPENROUTER_IMAGE_MODEL.endswith(":free"):
        models.append(_model(
            "openrouter", OPENROUTER_IMAGE_MODEL,
            f"OpenRouter Image · {OPENROUTER_IMAGE_MODEL}", bool(OPENROUTER_API_KEY),
            accepts_images=True,
            image_mimes=("image/png", "image/jpeg", "image/gif", "image/webp"),
            max_images=MAX_AI_ATTACHMENTS,
            generates_images=True,
        ))

    return models


def public_catalog() -> dict:
    models = configured_models()
    providers = []
    for provider, label, configured in (
        ("gemini", "Google Gemini", bool(GEMINI_API_KEY)),
        ("groq", "Groq", bool(GROQ_API_KEY)),
        ("openrouter", "OpenRouter", bool(OPENROUTER_API_KEY)),
    ):
        providers.append({
            "id": provider,
            "label": label,
            "configured": configured,
            "models": [item.public() for item in models if item.provider == provider and item.free_tier],
        })
    return {
        "providers": providers,
        "auto": {
            "max_attachments": MAX_AI_ATTACHMENTS,
            "max_file_bytes": MAX_UPLOAD_SIZE_BYTES,
            "max_total_bytes": MAX_AI_REQUEST_ATTACHMENT_BYTES,
        },
    }


def resolve_candidates(provider: str, model: str | None, prompt: str, attachments: list) -> list[ProviderModel]:
    """Resolve compatible configured routes; auto mode only retries free providers."""
    if len(attachments) > MAX_AI_ATTACHMENTS:
        raise HTTPException(status_code=413, detail=f"A message can include up to {MAX_AI_ATTACHMENTS} files.")
    if any(item.size_bytes > MAX_UPLOAD_SIZE_BYTES for item in attachments):
        raise HTTPException(status_code=413, detail="One or more attached files exceed the application file-size limit.")
    if sum(item.size_bytes for item in attachments) > MAX_AI_REQUEST_ATTACHMENT_BYTES:
        raise HTTPException(status_code=413, detail=f"The total attachment size cannot exceed {MAX_AI_REQUEST_ATTACHMENT_BYTES // (1024 * 1024)} MB per message.")
    all_models = configured_models()
    free_image_request = any(term in prompt.lower() for term in (
        "generate an image", "create an image", "draw me", "make an image",
    ))

    if provider != "auto":
        candidates = [entry for entry in all_models if entry.provider == provider]
        if model:
            candidates = [entry for entry in candidates if entry.model == model]
        if not candidates:
            raise HTTPException(status_code=422, detail="The selected provider or model is not available.")
        if not any(entry.free_tier for entry in candidates):
            raise HTTPException(status_code=422, detail="This model is not enabled for automatic free-tier use.")
        configured_candidates = [entry for entry in candidates if entry.available and entry.free_tier]
        if not configured_candidates:
            raise HTTPException(status_code=503, detail=f"Add the {provider.upper()} API key to backend/.env to use this model.")
        if not model and any(item.content_type.startswith("image/") for item in attachments):
            configured_candidates.sort(key=lambda entry: not entry.accepts_images)
        elif not model and free_image_request:
            configured_candidates.sort(key=lambda entry: not entry.generates_images)
        candidate = configured_candidates[0]
        if candidate.generates_images and not free_image_request:
            # A configured image model remains usable for ordinary prompts too.
            pass
        validate_attachment_support(candidate, attachments)
        return [candidate]

    if model:
        raise HTTPException(status_code=422, detail="Choose a provider before choosing a model.")

    models_by_provider = {name: [entry for entry in all_models if entry.provider == name and entry.available]
                          for name in ("gemini", "groq", "openrouter")}
    order = [name.strip().lower() for name in AI_PROVIDER_ORDER.split(",") if name.strip()]

    candidates: list[ProviderModel] = []
    for provider_name in order:
        options = [entry for entry in models_by_provider.get(provider_name, []) if entry.free_tier]
        if free_image_request:
            options = [entry for entry in options if entry.generates_images and entry.free_tier]
        elif any(item.content_type.startswith("image/") for item in attachments):
            options = [entry for entry in options if entry.accepts_images]
        if not options:
            continue
        selected = options[0]
        try:
            validate_attachment_support(selected, attachments)
        except HTTPException:
            continue
        candidates.append(selected)

    if not candidates and free_image_request:
        raise HTTPException(status_code=503, detail="No confirmed free-tier image-generation model is configured. You can still choose a compatible paid model manually if you enable one in backend/.env.")
    if not candidates:
        if any(item.content_type.startswith("image/") for item in attachments):
            raise HTTPException(status_code=422, detail="No configured model can accept these image attachments. Select a vision model or configure one in backend/.env.")
        has_provider_key = bool(GEMINI_API_KEY or GROQ_API_KEY or OPENROUTER_API_KEY)
        if not has_provider_key:
            raise HTTPException(status_code=503, detail="No AI provider is configured. Add at least one provider API key to backend/.env.")
        raise HTTPException(status_code=503, detail="No configured free-tier model is available for this request. Check provider model settings in backend/.env.")
    return candidates


def validate_attachment_support(model: ProviderModel, attachments: list) -> None:
    if len(attachments) > model.max_attachments:
        raise HTTPException(status_code=413, detail=f"{model.label} accepts up to {model.max_attachments} attachments per request.")
    total_size = sum(item.size_bytes for item in attachments)
    if any(item.size_bytes > model.max_file_bytes for item in attachments):
        raise HTTPException(status_code=413, detail=f"{model.label} accepts files up to {model.max_file_bytes // (1024 * 1024)} MB each.")
    if total_size > model.max_total_bytes:
        limit_mb = model.max_total_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"The selected model accepts up to {limit_mb} MB of attachments per request.")
    images = [item for item in attachments if item.content_type.startswith("image/")]
    if images and not model.accepts_images:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"{model.label} does not accept image input. Choose a vision-capable model.")
    if len(images) > model.max_images:
        raise HTTPException(status_code=413, detail=f"{model.label} accepts up to {model.max_images} images per request.")
    unsupported = [item for item in images if item.content_type not in model.image_mimes]
    if unsupported:
        raise HTTPException(status_code=422, detail=f"{model.label} does not support {unsupported[0].content_type} image input.")
