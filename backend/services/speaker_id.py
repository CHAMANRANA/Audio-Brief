"""Identify real speaker names from the transcript using OpenRouter.

Only names supported by the transcript itself are suggested (self
introductions, being addressed by name, third-person references). Speakers
whose name cannot be determined come back with name=None.
"""

from typing import Any

from schemas import SpeakerSuggestion, SpeakerSuggestions
from services import analysis

SYSTEM_PROMPT = (
    "You identify the real names of speakers in a diarized transcript. "
    "Use only evidence from the transcript: self-introductions, how other speakers "
    "address someone by name, or clear third-person references. Never guess from "
    "voice, topic or stereotypes. If a speaker's name is not clearly supported by "
    "the transcript, return null for that speaker. Return JSON only, with no "
    "markdown fences and no commentary."
)

SCHEMA_HINT = """Return JSON with exactly this shape:
{"suggestions": [{"speaker": "SPEAKER_00", "name": "real name or null", "reason": "short evidence from the transcript"}]}
Include exactly one entry for every speaker label listed."""


def _speakers_in_order(transcript: dict[str, Any]) -> list[str]:
    speakers: list[str] = []
    for seg in transcript.get("segments") or []:
        speaker = seg.get("speaker")
        if speaker and speaker not in speakers:
            speakers.append(speaker)
    return speakers


async def identify_speakers(
    transcript: dict[str, Any],
    speaker_names: dict[str, str] | None,
    model: str,
) -> list[dict[str, Any]]:
    speakers = _speakers_in_order(transcript)
    if not speakers:
        raise ValueError("Transcript has no speaker labels; run diarization first")

    lines = []
    for seg in transcript.get("segments") or []:
        speaker = seg.get("speaker") or "UNKNOWN"
        text = (seg.get("text") or "").strip()
        if text:
            lines.append(f"{speaker}: {text}")
    if not lines:
        raise ValueError("Transcript is empty; nothing to identify")

    names = speaker_names or {}
    current = ", ".join(
        f"{speaker} is currently shown as '{names[speaker]}'"
        for speaker in speakers
        if names.get(speaker) and names[speaker] != speaker
    )
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"{SCHEMA_HINT}\n\nSpeaker labels: {', '.join(speakers)}\n"
                + (f"Current display names: {current}\n" if current else "")
                + f"\nTRANSCRIPT:\n" + "\n".join(lines)
            ),
        },
    ]
    result: SpeakerSuggestions = await analysis._call_and_validate(
        messages, model, SpeakerSuggestions
    )

    by_speaker = {s.speaker: s for s in result.suggestions}
    used: set[str] = set()
    cleaned: list[dict[str, Any]] = []
    for speaker in speakers:
        suggestion = by_speaker.get(speaker)
        name = (suggestion.name or "").strip() if suggestion else ""
        reason = (suggestion.reason or "").strip() if suggestion else ""
        if len(name) > 60:
            name = name[:60].strip()
        if name and name.lower() in used:
            reason = f"Name '{name}' was already suggested for another speaker"
            name = ""
        if name:
            used.add(name.lower())
        cleaned.append(
            {
                "speaker": speaker,
                "name": name or None,
                "reason": reason or None,
            }
        )
    return cleaned
