import base64
import io
import logging
import mimetypes
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from uuid import uuid4

from fastapi import HTTPException
from google import genai
from google.genai import types
from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI

from app.core.config import (
    GEMINI_API_KEY,
    GROQ_API_KEY,
    GROQ_BASE_URL,
    MAX_UPLOAD_SIZE_BYTES,
    OPENROUTER_API_KEY,
    OPENROUTER_BASE_URL,
)
from app.services.file_processing import (
    GENERATED_MIME_TYPES,
    GeneratedMedia,
    extract_document_text,
    normalize_image,
)
from app.services.provider_catalog import ProviderModel


@dataclass
class ProviderChunk:
    provider: str
    model: str
    text: str = ""
    media: list[GeneratedMedia] = field(default_factory=list)
    usage: dict | None = None


class ProviderFailure(Exception):
    def __init__(self, provider: str, status_code: int | None, detail: str):
        self.provider = provider
        self.status_code = status_code
        self.detail = detail
        self.retryable = status_code in {404, 408, 429, 500, 502, 503, 504} or status_code is None
        super().__init__(detail)


def _client_for(candidate: ProviderModel) -> AsyncOpenAI:
    if candidate.provider == "groq":
        if not GROQ_API_KEY:
            raise ProviderFailure("groq", 401, "Groq is not configured.")
        return AsyncOpenAI(api_key=GROQ_API_KEY, base_url=GROQ_BASE_URL)
    if candidate.provider == "openrouter":
        if not OPENROUTER_API_KEY:
            raise ProviderFailure("openrouter", 401, "OpenRouter is not configured.")
        return AsyncOpenAI(
            api_key=OPENROUTER_API_KEY,
            base_url=OPENROUTER_BASE_URL,
            default_headers={"X-Title": "Clarity AI Workspace"},
        )
    raise ValueError(f"Unsupported OpenAI-compatible provider: {candidate.provider}")


def _safe_provider_failure(provider: str, error: Exception) -> ProviderFailure:
    status_code = getattr(error, "status_code", None)
    if status_code is None:
        status_code = getattr(error, "code", None)
    try:
        status_code = int(status_code) if status_code is not None else None
    except (TypeError, ValueError):
        status_code = None

    if status_code == 429:
        detail = "The provider's free-tier rate limit was reached. Try another provider or wait before retrying."
    elif status_code in {401, 403}:
        detail = f"{provider.title()} rejected its server-side API key. Check the backend environment configuration."
    elif status_code in {400, 404, 422}:
        detail = "The selected model is unavailable or does not support this request. Choose a compatible model."
    elif status_code in {408, 500, 502, 503, 504} or status_code is None:
        detail = f"{provider.title()} is temporarily unavailable. Please try again."
    else:
        detail = f"{provider.title()} could not complete the request."
    logging.warning("AI provider %s failed with status %s (%s)", provider, status_code, type(error).__name__)
    return ProviderFailure(provider, status_code, detail)


def _extract_output_media(value) -> list[GeneratedMedia]:
    outputs = []
    if not value:
        return outputs

    if isinstance(value, (list, tuple)):
        for item in value:
            outputs.extend(_extract_output_media(item))
        return outputs

    if isinstance(value, dict):
        image = value.get("image_url") or value.get("image") or value.get("file") or value.get("data")
        if isinstance(image, dict):
            image = image.get("url") or image.get("data") or image.get("data_uri")
        mime = value.get("mime_type") or value.get("mimeType") or value.get("content_type")
        if isinstance(image, str) and image.startswith("data:"):
            try:
                header, encoded = image.split(",", 1)
                mime = mime or header[5:].split(";", 1)[0]
                payload = base64.b64decode(encoded, validate=True)
                mime = (mime or "image/png").lower()
                if payload and len(payload) <= MAX_UPLOAD_SIZE_BYTES and mime in GENERATED_MIME_TYPES:
                    extension = mimetypes.guess_extension(mime) or ".bin"
                    outputs.append(GeneratedMedia(f"generated-{uuid4().hex[:10]}{extension}", mime, payload))
            except (ValueError, TypeError):
                pass
        return outputs

    return outputs


def _openai_messages(messages: list[dict]) -> list[dict]:
    result = []
    for message in messages:
        role = "assistant" if message["role"] in {"assistant", "model"} else "user"
        attachments = message.get("attachments", [])
        if role != "user" or not attachments:
            result.append({"role": role, "content": message["content"]})
            continue

        text = message["content"]
        images = []
        for attachment in attachments:
            filename = attachment["filename"]
            content_type = attachment["content_type"]
            data = attachment["data"]
            if content_type.startswith("image/"):
                image_data, image_type = normalize_image(data, filename)
                encoded = base64.b64encode(image_data).decode("ascii")
                images.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:{image_type};base64,{encoded}"},
                })
            else:
                extracted = extract_document_text(filename, content_type, data)
                text += f"\n\n[Attached file: {filename}]\n{extracted}\n[End of attached file]"

        content = [{"type": "text", "text": text}, *images]
        result.append({"role": role, "content": content})
    return result


async def _stream_openai_compatible(candidate: ProviderModel, messages: list[dict]) -> AsyncIterator[ProviderChunk]:
    client = _client_for(candidate)
    try:
        request = {
            "model": candidate.model,
            "messages": _openai_messages(messages),
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if candidate.generates_images:
            request["modalities"] = ["text", "image"]
        stream = await client.chat.completions.create(**request)
        async for event in stream:
            text = ""
            media = []
            for choice in event.choices or []:
                delta = choice.delta
                if isinstance(delta.content, str):
                    text += delta.content
                elif delta.content:
                    for part in delta.content:
                        if isinstance(part, dict) or hasattr(part, "model_dump"):
                            item = part if isinstance(part, dict) else part.model_dump(exclude_none=True)
                            text += item.get("text", "") or ""
                            media.extend(_extract_output_media(item))
                media.extend(_extract_output_media(getattr(delta, "images", None)))
            usage_event = getattr(event, "usage", None)
            usage = None
            if usage_event:
                usage = {
                    "prompt_tokens": getattr(usage_event, "prompt_tokens", None),
                    "completion_tokens": getattr(usage_event, "completion_tokens", None),
                    "total_tokens": getattr(usage_event, "total_tokens", None),
                }
            if text or media or usage:
                yield ProviderChunk(candidate.provider, candidate.model, text=text, media=media, usage=usage)
    except (APIStatusError, APIConnectionError, APITimeoutError) as error:
        raise _safe_provider_failure(candidate.provider, error) from error
    except ProviderFailure:
        raise
    except HTTPException:
        raise
    except Exception as error:
        raise _safe_provider_failure(candidate.provider, error) from error
    finally:
        await client.close()


async def _stream_gemini(candidate: ProviderModel, messages: list[dict]) -> AsyncIterator[ProviderChunk]:
    if not GEMINI_API_KEY:
        raise ProviderFailure("gemini", 401, "Gemini is not configured.")
    client = genai.Client(api_key=GEMINI_API_KEY)
    uploaded_files = []
    try:
        contents = []
        for message in messages:
            role = "model" if message["role"] in {"assistant", "model"} else "user"
            parts = [{"text": message["content"]}]
            for attachment in message.get("attachments", []):
                content_type = attachment["content_type"]
                data = attachment["data"]
                filename = attachment["filename"]
                if content_type == "application/pdf":
                    remote_file = await client.aio.files.upload(
                        file=io.BytesIO(data),
                        config=types.UploadFileConfig(mime_type=content_type, display_name=filename),
                    )
                    if remote_file.name:
                        uploaded_files.append(remote_file.name)
                    parts.append({"file_data": {"file_uri": remote_file.uri, "mime_type": remote_file.mime_type or content_type}})
                elif content_type.startswith("image/"):
                    parts.append({"inline_data": {"mime_type": content_type, "data": data}})
                else:
                    text = extract_document_text(filename, content_type, data)
                    parts.append({"text": f"\n\n[Attached file: {filename}]\n{text}\n[End of attached file]"})
            contents.append({"role": role, "parts": parts})

        config = None
        if candidate.generates_images:
            config = types.GenerateContentConfig(response_modalities=["TEXT", "IMAGE"])

        response = await client.aio.models.generate_content_stream(
            model=candidate.model,
            contents=contents,
            config=config,
        )
        async for event in response:
            text = event.text or ""
            media = []
            for choice in event.candidates or []:
                for part in getattr(getattr(choice, "content", None), "parts", []) or []:
                    inline = getattr(part, "inline_data", None)
                    if inline and inline.data:
                        mime = inline.mime_type or "application/octet-stream"
                        if mime in GENERATED_MIME_TYPES and len(inline.data) <= MAX_UPLOAD_SIZE_BYTES:
                            extension = mimetypes.guess_extension(mime) or ".bin"
                            media.append(GeneratedMedia(f"gemini-{uuid4().hex[:10]}{extension}", mime, inline.data))
                    file_ref = getattr(part, "file_data", None)
                    if file_ref and file_ref.file_uri:
                        # The Files API is used for input; only inline provider output is persisted.
                        continue
            metadata = getattr(event, "usage_metadata", None)
            usage = None
            if metadata:
                usage = {
                    "prompt_tokens": getattr(metadata, "prompt_token_count", None),
                    "completion_tokens": getattr(metadata, "candidates_token_count", None),
                    "total_tokens": getattr(metadata, "total_token_count", None),
                }
            if text or media or usage:
                yield ProviderChunk(candidate.provider, candidate.model, text=text, media=media, usage=usage)
    except ProviderFailure:
        raise
    except HTTPException:
        raise
    except Exception as error:
        raise _safe_provider_failure("gemini", error) from error
    finally:
        for name in uploaded_files:
            try:
                await client.aio.files.delete(name=name)
            except Exception:
                logging.warning("Gemini temporary file cleanup failed")
        await client.aio.aclose()


async def _provider_stream(candidate: ProviderModel, messages: list[dict]) -> AsyncIterator[ProviderChunk]:
    if candidate.provider == "gemini":
        async for chunk in _stream_gemini(candidate, messages):
            yield chunk
    else:
        async for chunk in _stream_openai_compatible(candidate, messages):
            yield chunk


async def generate_ai_response_stream_async(
    messages: list[dict], candidates: list[ProviderModel],
) -> AsyncIterator[ProviderChunk]:
    """Stream from the selected provider, falling back only before output starts."""
    for index, candidate in enumerate(candidates):
        output_started = False
        try:
            async for chunk in _provider_stream(candidate, messages):
                if chunk.text or chunk.media:
                    output_started = True
                yield chunk
            return
        except ProviderFailure as error:
            can_fallback = index < len(candidates) - 1 and error.retryable and not output_started
            if can_fallback:
                logging.info("Retrying automatic provider routing after %s failure from %s", error.status_code, candidate.provider)
                continue
            raise HTTPException(status_code=error.status_code or 502, detail=error.detail) from error


async def generate_ai_response_with_usage(
    messages: list[dict], candidates: list[ProviderModel],
) -> tuple[str, dict, str, str, list[GeneratedMedia]]:
    response_text = ""
    usage = {}
    provider = ""
    model = ""
    media: list[GeneratedMedia] = []
    async for chunk in generate_ai_response_stream_async(messages, candidates):
        response_text += chunk.text
        provider, model = chunk.provider, chunk.model
        media.extend(chunk.media)
        if chunk.usage:
            usage = chunk.usage
    if not response_text.strip() and not media:
        raise HTTPException(status_code=502, detail="The AI provider returned an empty response.")
    return response_text, usage, provider, model, media
