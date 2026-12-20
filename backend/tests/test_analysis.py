import json

import pytest

from services import analysis


def _transcript(n_segments: int = 2) -> dict:
    return {
        "language": "en",
        "diarize": True,
        "segments": [
            {
                "start": float(i * 2),
                "end": float(i * 2 + 2),
                "speaker": "SPEAKER_00" if i % 2 == 0 else "SPEAKER_01",
                "text": f"Segment number {i} talks about the roadmap.",
            }
            for i in range(n_segments)
        ],
    }


VALID_RESULT = {
    "short_summary": "A short summary.",
    "detailed_summary": "A detailed summary.",
    "key_points": ["Point one"],
    "topics": ["Roadmap"],
    "decisions": ["Ship it"],
    "action_items": [{"task": "Do it", "owner": "Alice", "due": None, "timestamp": 1.5}],
    "speaker_analysis": [
        {"speaker": "SPEAKER_00", "summary": "Spoke first.", "key_points": ["k"], "action_items": []}
    ],
}


def test_chunk_text_splits_on_lines():
    text = "\n".join(f"line {i} " + "x" * 20 for i in range(10))
    chunks = analysis.chunk_text(text, 100)
    assert len(chunks) > 1
    assert all(len(c) <= 100 for c in chunks)
    assert "\n".join(chunks) == text


def test_chunk_text_single_chunk():
    assert analysis.chunk_text("short", 100) == ["short"]


def test_extract_json_strips_fences():
    assert analysis._extract_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert analysis._extract_json('Here you go: {"a": 2} done') == {"a": 2}


def test_transcript_hash_changes_with_model_and_content():
    t = _transcript()
    h1 = analysis.transcript_hash(t, "model-a")
    assert h1 == analysis.transcript_hash(t, "model-a")
    assert h1 != analysis.transcript_hash(t, "model-b")
    t2 = _transcript()
    t2["segments"][0]["text"] = "changed"
    assert h1 != analysis.transcript_hash(t2, "model-a")


def test_format_transcript_uses_speaker_names():
    text = analysis.format_transcript(_transcript(1), {"SPEAKER_00": "Alice"})
    assert text == "[0.0s - 2.0s] Alice: Segment number 0 talks about the roadmap."


async def test_generate_analysis_single_chunk(monkeypatch):
    calls = []

    async def fake_chat(messages, model):
        calls.append(model)
        return json.dumps(VALID_RESULT)

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    result = await analysis.generate_analysis(_transcript(), "model-a", chunk_chars=12000)
    assert result["short_summary"] == "A short summary."
    assert result["action_items"][0]["task"] == "Do it"
    assert calls == ["model-a"]


async def test_generate_analysis_retries_invalid_json(monkeypatch):
    responses = iter(["not json at all", json.dumps(VALID_RESULT)])

    async def fake_chat(messages, model):
        return next(responses)

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    result = await analysis.generate_analysis(_transcript(), "model-a", chunk_chars=12000)
    assert result["short_summary"] == "A short summary."


async def test_generate_analysis_raises_after_two_invalid_responses(monkeypatch):
    async def fake_chat(messages, model):
        return "still not json"

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    with pytest.raises(ValueError):
        await analysis.generate_analysis(_transcript(), "model-a", chunk_chars=12000)


async def test_generate_analysis_chunked_map_reduce(monkeypatch):
    prompts = []

    async def fake_chat(messages, model):
        user = messages[-1]["content"]
        prompts.append(user)
        if "TRANSCRIPT PART" in user:
            return json.dumps(
                {
                    "short_summary": "part",
                    "key_points": ["p"],
                    "topics": ["t"],
                    "decisions": [],
                    "action_items": [],
                }
            )
        return json.dumps(VALID_RESULT)

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    transcript = _transcript(30)
    result = await analysis.generate_analysis(transcript, "model-a", chunk_chars=400)
    assert result["short_summary"] == "A short summary."
    part_prompts = [p for p in prompts if "TRANSCRIPT PART" in p]
    assert len(part_prompts) > 1
    assert "Merge them into one final analysis" in prompts[-1]
