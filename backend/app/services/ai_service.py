
from collections.abc import Iterator, AsyncIterator

from google import genai

from app.core.config import GEMINI_API_KEY, GEMINI_MODEL


client = genai.Client(api_key=GEMINI_API_KEY)


def prepare_gemini_messages(messages: list[dict]) -> list[dict]:
    gemini_messages = []

    for message in messages:
        role = message["role"]

        if role == "assistant":
            role = "model"

        gemini_messages.append({
            "role": role,
            "parts": [{"text": message["content"]}],
        })

    return gemini_messages


def generate_ai_response_stream(messages: list[dict]) -> Iterator:
    """Generate an AI response using synchronous streaming."""

    response = client.models.generate_content_stream(
        model=GEMINI_MODEL,
        contents=prepare_gemini_messages(messages),
    )

    for chunk in response:
        if chunk.text:
            yield chunk


async def generate_ai_response_stream_async(
    messages: list[dict],
) -> AsyncIterator:
    """Generate an AI response using asynchronous streaming."""

    response = await client.aio.models.generate_content_stream(
        model=GEMINI_MODEL,
        contents=prepare_gemini_messages(messages),
    )

    async for chunk in response:
        if chunk.text:
            yield chunk


def generate_ai_response_with_usage(
    messages: list[dict],
) -> tuple[str, dict[str, int | None]]:

    gemini_messages = prepare_gemini_messages(messages)

    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=gemini_messages,
    )

    metadata = getattr(response, "usage_metadata", None)

    usage = {
        "prompt_tokens": getattr(metadata, "prompt_token_count", None),
        "completion_tokens": getattr(metadata, "candidates_token_count", None),
        "total_tokens": getattr(metadata, "total_token_count", None),
    }

    return response.text or "", usage


def generate_ai_response(messages: list[dict]) -> str:
    response, _usage = generate_ai_response_with_usage(messages)
    return response
