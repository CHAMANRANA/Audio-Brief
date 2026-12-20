from typing import Any


def compute_talk_time(transcript: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Talk-time per speaker from the original (unmerged) diarized segments."""
    segments = (transcript or {}).get("segments") or []
    totals: dict[str, float] = {}
    for seg in segments:
        speaker = seg.get("speaker") or "SPEAKER_00"
        duration = max(0.0, float(seg.get("end", 0)) - float(seg.get("start", 0)))
        totals[speaker] = totals.get(speaker, 0.0) + duration

    total = sum(totals.values())
    items = [
        {
            "speaker": speaker,
            "seconds": round(seconds, 2),
            "percent": round((seconds / total) * 100, 1) if total > 0 else 0.0,
        }
        for speaker, seconds in totals.items()
    ]
    items.sort(key=lambda item: item["seconds"], reverse=True)
    return items
