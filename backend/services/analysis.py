"""OpenRouter analysis: summaries, key points, topics, decisions, action items
and speaker-wise analysis. Structured JSON validated with Pydantic, one retry
on a schema failure, long transcripts chunked map-reduce style.
"""

import hashlib
import json
import re
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError

from config import ANALYSIS_PROMPT_VERSION, settings
from schemas import AnalysisResult
from services.secrets import get_secret

SYSTEM_PROMPT = (
    "You are an audio intelligence assistant. You analyse meeting and interview "
    "transcripts and return a single JSON object. Be concise, factual and only use "
    "information present in the transcript. Never invent names, dates, owners or tasks. "
    "Return JSON only, with no markdown fences and no commentary."
)

FULL_SCHEMA_HINT = """Return JSON with exactly these keys:
{
  "short_summary": "2-3 sentence summary",
  "detailed_summary": "one or more paragraphs covering the whole recording",
  "key_points": ["most important points"],
  "topics": ["short topic labels"],
  "decisions": ["decisions that were made"],
  "action_items": [{"task": "...", "owner": "name or null", "due": "date/time or null", "timestamp": 12.3}],
  "speaker_analysis": [{"speaker": "speaker label as shown in transcript", "summary": "...", "key_points": ["..."], "action_items": ["..."]}]
}
Use null for unknown owner/due/timestamp. Timestamps are seconds from the start of the recording."""


class PartialNotes(BaseModel):
    short_summary: str = ""
    key_points: list[str] = Field(default_factory=list)
    topics: list[str] = Field(default_factory=list)
    decisions: list[str] = Field(default_factory=list)
    action_items: list[dict[str, Any]] = Field(default_factory=list)


def transcript_hash(transcript: dict[str, Any], model: str) -> str:
    payload = json.dumps(
        {"transcript": transcript, "model": model, "prompt_version": ANALYSIS_PROMPT_VERSION},
        sort_keys=True,
        default=str,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def format_transcript(
    transcript: dict[str, Any], speaker_names: dict[str, str] | None = None
) -> str:
    names = speaker_names or {}
    lines = []
    for seg in transcript.get("segments") or []:
        speaker = seg.get("speaker") or "SPEAKER_00"
        speaker = names.get(speaker, speaker)
        text = (seg.get("text") or "").strip()
        if not text:
            continue
        lines.append(f"[{float(seg.get('start', 0)):.1f}s - {float(seg.get('end', 0)):.1f}s] {speaker}: {text}")
    return "\n".join(lines)


def chunk_text(text: str, max_chars: int) -> list[str]:
    if len(text) <= max_chars:
        return [text]
    chunks: list[str] = []
    current: list[str] = []
    size = 0
    for line in text.split("\n"):
        if current and size + len(line) + 1 > max_chars:
            chunks.append("\n".join(current))
            current = []
            size = 0
        current.append(line)
        size += len(line) + 1
    if current:
        chunks.append("\n".join(current))
    return chunks


def _extract_json(content: str) -> dict[str, Any]:
    text = content.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end < start:
        raise ValueError("No JSON object found in model response")
    return json.loads(text[start : end + 1])


async def _chat(messages: list[dict[str, str]], model: str, json_mode: bool = True) -> str:
    api_key = await get_secret("openrouter_api_key")
    if not api_key:
        raise RuntimeError(
            "OpenRouter API key is not configured. Add it in Configure > API tokens."
        )
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    body: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.2,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    async with httpx.AsyncClient(timeout=180) as client:
        response = await client.post(settings.openrouter_url, headers=headers, json=body)
        if response.status_code >= 400:
            raise RuntimeError(
                f"OpenRouter request failed ({response.status_code}): {response.text[:300]}"
            )
        data = response.json()
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError(f"Unexpected OpenRouter response: {str(data)[:300]}") from exc


async def _call_and_validate(
    messages: list[dict[str, str]], model: str, schema: type[BaseModel]
) -> BaseModel:
    last_error: Exception | None = None
    current = list(messages)
    for _ in range(2):
        content = await _chat(current, model)
        try:
            return schema.model_validate(_extract_json(content))
        except (ValidationError, ValueError) as exc:
            last_error = exc
            current = current + [
                {"role": "assistant", "content": content},
                {
                    "role": "user",
                    "content": (
                        "Your previous response was invalid: "
                        f"{str(exc)[:500]}. Return only valid JSON matching the schema."
                    ),
                },
            ]
    raise ValueError(f"Analysis response failed validation: {last_error}")


async def generate_analysis(
    transcript: dict[str, Any],
    model: str,
    chunk_chars: int = 12000,
    speaker_names: dict[str, str] | None = None,
) -> dict[str, Any]:
    text = format_transcript(transcript, speaker_names)
    if not text.strip():
        raise ValueError("Transcript is empty; nothing to analyse")

    chunks = chunk_text(text, chunk_chars)
    if len(chunks) == 1:
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"{FULL_SCHEMA_HINT}\n\nTRANSCRIPT:\n{text}"},
        ]
        result = await _call_and_validate(messages, model, AnalysisResult)
        return result.model_dump()

    partials: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks, start=1):
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": (
                    "This is part "
                    f"{idx} of {len(chunks)} of a longer transcript. Extract notes as JSON with keys: "
                    '{"short_summary": "...", "key_points": ["..."], "topics": ["..."], '
                    '"decisions": ["..."], "action_items": [{"task": "...", "owner": null, '
                    '"due": null, "timestamp": 12.3}]}\n\nTRANSCRIPT PART:\n'
                    f"{chunk}"
                ),
            },
        ]
        partial = await _call_and_validate(messages, model, PartialNotes)
        partials.append(partial.model_dump())

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"{FULL_SCHEMA_HINT}\n\nThese are notes from {len(chunks)} consecutive parts of one "
                "recording. Merge them into one final analysis of the whole recording:\n"
                f"{json.dumps(partials, ensure_ascii=False)}"
            ),
        },
    ]
    result = await _call_and_validate(messages, model, AnalysisResult)
    return result.model_dump()
