import json
import shutil
import subprocess
import time

import pytest

from services import analysis, exports, video
from tests.conftest import fake_transcript


def _upload(client, name="clip.wav", diarize=True):
    response = client.post(
        "/api/recordings",
        files={"file": (name, b"RIFF0000WAVEfmt ", "audio/wav")},
        params={"diarize": str(diarize).lower()},
    )
    assert response.status_code == 202, response.text
    return response.json()


def _wait(client, recording_id, timeout=10.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = client.get(f"/api/recordings/{recording_id}").json()
        if last["status"] in ("completed", "failed"):
            return last
        time.sleep(0.05)
    raise AssertionError(f"timed out, last={last}")


def _plan_json() -> str:
    return json.dumps(
        {
            "styles": [
                {
                    "name": "Host",
                    "fontname": "Arial",
                    "fontsize": 34,
                    "primary_colour": "&H0000FFFF",
                    "bold": True,
                    "alignment": 8,
                    "margin_v": 40,
                    "prefix": "{\\pos(640,60)}",
                },
                {
                    "name": "Guest",
                    "fontname": "Arial",
                    "fontsize": 30,
                    "primary_colour": "&H00FFFF00",
                    "italic": True,
                    "alignment": 2,
                },
            ],
            "speaker_styles": {"SPEAKER_00": "Host", "SPEAKER_01": "Guest"},
        }
    )


def _dialogues(ass: str) -> list[str]:
    return [line for line in ass.splitlines() if line.startswith("Dialogue:")]


def test_build_styled_ass_applies_per_speaker_styles():
    from schemas import AssStylePlan
    from services import custom_subtitles

    plan = AssStylePlan.model_validate(json.loads(_plan_json()))
    content = custom_subtitles.build_styled_ass(fake_transcript(True), None, plan)
    base = exports.build_export(fake_transcript(True), "ass", None)

    base_lines = _dialogues(base)
    new_lines = _dialogues(content)
    assert len(new_lines) == len(base_lines) == 2
    for old, new in zip(base_lines, new_lines):
        old_parts = old.split(",", 9)
        new_parts = new.split(",", 9)
        assert old_parts[1] == new_parts[1]
        assert old_parts[2] == new_parts[2]
        assert new_parts[9].replace("{\\pos(640,60)}", "") == old_parts[9]

    assert "PlayResX: 1280" in content
    assert "PlayResY: 720" in content
    assert "Style: Host,Arial,34,&H0000FFFF" in content
    assert "Style: Guest,Arial,30,&H00FFFF00" in content
    assert ",Host, NTP," in new_lines[0]
    assert new_lines[0].split(",", 9)[9].startswith("{\\pos(640,60)}SPEAKER_00 : ")
    assert ",Guest, NTP," in new_lines[1]
    assert not new_lines[1].split(",", 9)[9].startswith("{")


def test_build_styled_ass_matches_renamed_speakers():
    from schemas import AssStylePlan
    from services import custom_subtitles

    plan = AssStylePlan.model_validate(json.loads(_plan_json()))
    content = custom_subtitles.build_styled_ass(
        fake_transcript(True), {"SPEAKER_00": "David"}, plan
    )
    lines = _dialogues(content)
    assert ",Host, NTP," in lines[0]
    assert "David : Hello everyone" in lines[0]
    assert ",Guest, NTP," in lines[1]


def test_build_styled_ass_unknown_speaker_uses_default_style():
    from schemas import AssStylePlan
    from services import custom_subtitles

    plan = AssStylePlan.model_validate(
        {"styles": [{"name": "Base", "primary_colour": "&H00FFFFFF"}], "speaker_styles": {}}
    )
    content = custom_subtitles.build_styled_ass(fake_transcript(True), None, plan)
    assert all(",Base, NTP," in line for line in _dialogues(content))


def test_ass_style_plan_validation():
    from pydantic import ValidationError

    from schemas import AssStyle, AssStylePlan

    with pytest.raises(ValidationError):
        AssStyle(name="Host", primary_colour="yellow")
    with pytest.raises(ValidationError):
        AssStyle(name="Host", prefix="hello {\\b1}")
    with pytest.raises(ValidationError):
        AssStyle(name="Host, Guest")
    with pytest.raises(ValidationError):
        AssStyle(name="Host", alignment=12)
    with pytest.raises(ValidationError):
        AssStylePlan(styles=[])
    style = AssStyle(name="Host", primary_colour="&HFFFF00")
    assert style.primary_colour == "&H00FFFF00"


async def test_generate_custom_ass_uses_style_plan(monkeypatch):
    from services import custom_subtitles

    calls = []

    async def fake_chat(messages, model, json_mode=True):
        calls.append({"messages": messages, "model": model, "json_mode": json_mode})
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    content = await custom_subtitles.generate_custom_ass(
        fake_transcript(True), {"SPEAKER_00": "David"}, "Host in yellow at the top", "test/model"
    )
    assert "Style: Host,Arial,34,&H0000FFFF" in content
    assert "David : Hello everyone" in content
    assert ",Host, NTP," in content
    assert len(calls) == 1
    assert calls[0]["json_mode"] is True
    assert calls[0]["model"] == "test/model"
    prompt = calls[0]["messages"][1]["content"]
    assert "Host in yellow at the top" in prompt
    assert "SPEAKER_00 (currently shown as 'David')" in prompt
    assert "SPEAKER_01" in prompt


async def test_generate_custom_ass_retries_invalid_plan(monkeypatch):
    from services import custom_subtitles

    responses = ["not json", _plan_json()]

    async def fake_chat(messages, model, json_mode=True):
        return responses.pop(0)

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    content = await custom_subtitles.generate_custom_ass(
        fake_transcript(True), None, "make it yellow", "test/model"
    )
    assert "Style: Host" in content


async def test_generate_custom_ass_fails_after_two_invalid_plans(monkeypatch):
    from services import custom_subtitles

    async def fake_chat(messages, model, json_mode=True):
        return json.dumps({"styles": [{"name": "Host", "primary_colour": "nope"}]})

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    with pytest.raises(ValueError, match="failed validation"):
        await custom_subtitles.generate_custom_ass(
            fake_transcript(True), None, "make it yellow", "test/model"
        )


def test_custom_subtitles_endpoint(client, fake_transcription, monkeypatch):
    rec = _upload(client)
    _wait(client, rec["id"])

    async def fake_chat(messages, model, json_mode=True):
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    response = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles",
        json={"instructions": "Speaker 0 in yellow bold at the top"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["filename"] == "clip.custom.ass"
    assert payload["model"]
    assert "Style: Host,Arial,34,&H0000FFFF" in payload["content"]
    assert "SPEAKER_00 : Hello everyone welcome to the meeting." in payload["content"]
    assert "Dialogue: 0,0:00:00.50,0:00:02.50,Host, NTP,0000,0000,0000,,{\\pos(640,60)}SPEAKER_00" in payload["content"]


def test_custom_subtitles_endpoint_errors(client, fake_transcription, monkeypatch):
    rec = _upload(client)
    _wait(client, rec["id"])

    empty = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "   "}
    )
    assert empty.status_code == 400

    too_long = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "x" * 4001}
    )
    assert too_long.status_code == 422

    async def failing_chat(messages, model, json_mode=True):
        raise RuntimeError("OpenRouter request failed (500): boom")

    monkeypatch.setattr(analysis, "_chat", failing_chat)
    upstream = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    )
    assert upstream.status_code == 502
    assert "boom" in upstream.json()["detail"]

    async def no_key(messages, model, json_mode=True):
        raise RuntimeError("OpenRouter API key is not configured. Add it in Configure > API tokens.")

    monkeypatch.setattr(analysis, "_chat", no_key)
    missing_key = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    )
    assert missing_key.status_code == 400

    assert client.post("/api/recordings/00000000-0000-0000-0000-000000000000/custom-subtitles", json={"instructions": "x"}).status_code == 404


def test_identify_speakers_endpoint(client, fake_transcription, monkeypatch):
    rec = _upload(client)
    _wait(client, rec["id"])

    async def fake_chat(messages, model, json_mode=True):
        return json.dumps(
            {
                "suggestions": [
                    {"speaker": "SPEAKER_00", "name": " David ", "reason": "addressed by name"},
                    {"speaker": "SPEAKER_01", "name": "Zira", "reason": "self introduction"},
                    {"speaker": "SPEAKER_99", "name": "Ghost", "reason": "not in transcript"},
                ]
            }
        )

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    response = client.post(f"/api/recordings/{rec['id']}/identify-speakers")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["model"]
    assert payload["suggestions"] == [
        {"speaker": "SPEAKER_00", "name": "David", "reason": "addressed by name"},
        {"speaker": "SPEAKER_01", "name": "Zira", "reason": "self introduction"},
    ]


def test_identify_speakers_nulls_missing_and_duplicate_names(client, fake_transcription, monkeypatch):
    rec = _upload(client)
    _wait(client, rec["id"])

    async def fake_chat(messages, model, json_mode=True):
        return json.dumps(
            {
                "suggestions": [
                    {"speaker": "SPEAKER_00", "name": "David", "reason": "a"},
                    {"speaker": "SPEAKER_01", "name": "david", "reason": "b"},
                ]
            }
        )

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    payload = client.post(f"/api/recordings/{rec['id']}/identify-speakers").json()
    assert payload["suggestions"][0]["name"] == "David"
    assert payload["suggestions"][1]["name"] is None
    assert "already suggested" in payload["suggestions"][1]["reason"]

    async def no_names(messages, model, json_mode=True):
        return json.dumps(
            {
                "suggestions": [
                    {"speaker": "SPEAKER_00", "name": "null", "reason": "no name"},
                    {"speaker": "SPEAKER_01", "name": "Unknown", "reason": "no name"},
                ]
            }
        )

    monkeypatch.setattr(analysis, "_chat", no_names)
    payload = client.post(f"/api/recordings/{rec['id']}/identify-speakers").json()
    assert payload["suggestions"] == [
        {"speaker": "SPEAKER_00", "name": None, "reason": "no name"},
        {"speaker": "SPEAKER_01", "name": None, "reason": "no name"},
    ]


def test_identify_speakers_requires_diarized_transcript(client, fake_transcription, monkeypatch):
    rec = _upload(client, diarize=False)
    _wait(client, rec["id"])
    from models import Recording

    plain = fake_transcript(False)
    for segment in plain["segments"]:
        segment.pop("speaker", None)

    async def _strip_speakers():
        await Recording.filter(id=rec["id"]).update(transcript=plain)

    client.portal.call(_strip_speakers)
    response = client.post(f"/api/recordings/{rec['id']}/identify-speakers")
    assert response.status_code == 400
    assert "speaker labels" in response.json()["detail"]


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_canvas_video_for_audio(client, fake_transcription, tmp_path):
    rec = _upload(client, "clip.wav")
    _wait(client, rec["id"])

    source = tmp_path / "source.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
            "-c:a", "pcm_s16le", str(source),
        ],
        capture_output=True,
        check=True,
        timeout=120,
    )
    from config import settings

    shutil.copyfile(source, settings.upload_dir / f"{rec['id']}.wav")

    response = client.post(f"/api/recordings/{rec['id']}/canvas-video")
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["mode"] == "canvas"
    assert payload["file_size"] > 0

    output = settings.upload_dir / f"{rec['id']}.canvas.mp4"
    assert output.exists()
    assert video.has_subtitle_stream(output)
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-show_entries", "stream=codec_type",
            "-of", "csv=p=0", str(output),
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )
    codec_types = probe.stdout.split()
    assert "video" in codec_types
    assert "audio" in codec_types
    assert "subtitle" in codec_types

    stream = client.get(f"/api/recordings/{rec['id']}/canvas-video")
    assert stream.status_code == 200
    assert stream.headers["content-type"] == "video/mp4"
    ranged = client.get(
        f"/api/recordings/{rec['id']}/canvas-video", headers={"Range": "bytes=0-99"}
    )
    assert ranged.status_code == 206
    assert len(ranged.content) == 100

    assert client.delete(f"/api/recordings/{rec['id']}/canvas-video").status_code == 204
    assert not output.exists()
    assert client.get(f"/api/recordings/{rec['id']}/canvas-video").status_code == 404


def test_canvas_video_rejects_video_recording(client, fake_transcription):
    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])
    response = client.post(f"/api/recordings/{rec['id']}/canvas-video")
    assert response.status_code == 400
    assert "already a video" in response.json()["detail"]


def test_canvas_video_missing_returns_404(client, fake_transcription):
    rec = _upload(client, "clip.wav")
    _wait(client, rec["id"])
    assert client.get(f"/api/recordings/{rec['id']}/canvas-video").status_code == 404


def _make_test_video(path, seconds=2):
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "lavfi", "-i", f"testsrc=size=320x240:rate=25:duration={seconds}",
            "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
            str(path),
        ],
        capture_output=True,
        check=True,
        timeout=120,
    )


def _ffprobe_types(path) -> list[str]:
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-show_entries", "stream=codec_type",
            "-of", "csv=p=0", str(path),
        ],
        capture_output=True,
        text=True,
        timeout=60,
    )
    return probe.stdout.split()


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_apply_custom_subtitles_burns_ass_into_video(client, fake_transcription, monkeypatch):
    from config import settings

    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])
    _make_test_video(settings.upload_dir / f"{rec['id']}.mp4")

    async def fake_chat(messages, model, json_mode=True):
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    generated = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles",
        json={"instructions": "Host in yellow at the top"},
    )
    assert generated.status_code == 200, generated.text
    entry = generated.json()
    assert entry["id"]
    assert entry["styles"] == ["Host", "Guest"]
    assert entry["has_video"] is False
    assert "Style: Host" in entry["content"]

    applied = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/apply"
    )
    assert applied.status_code == 200, applied.text
    payload = applied.json()
    assert payload["video_url"] == (
        f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/video"
    )
    assert payload["file_size"] > 0

    output = settings.upload_dir / f"{rec['id']}.custom-{entry['id']}.mp4"
    assert output.exists()
    assert not video.has_subtitle_stream(output)
    codec_types = _ffprobe_types(output)
    assert "video" in codec_types
    assert "audio" in codec_types
    assert "subtitle" not in codec_types

    listed = client.get(f"/api/recordings/{rec['id']}/custom-subtitles").json()["items"]
    assert len(listed) == 1
    assert listed[0]["has_video"] is True
    assert listed[0]["video_url"].endswith(f"/custom-subtitles/{entry['id']}/video")

    video_url = f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/video"
    stream = client.get(video_url)
    assert stream.status_code == 200
    assert stream.headers["content-type"] == "video/mp4"
    ranged = client.get(video_url, headers={"Range": "bytes=0-99"})
    assert ranged.status_code == 206
    assert len(ranged.content) == 100
    download = client.get(f"{video_url}?download=true")
    assert download.status_code == 200
    assert "clip.custom.mp4" in download.headers.get("content-disposition", "")

    ass = client.get(f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/ass")
    assert ass.status_code == 200
    assert "Style: Host" in ass.text
    assert "clip.custom.ass" in ass.headers.get("content-disposition", "")

    assert client.delete(f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}").status_code == 204
    assert not output.exists()
    assert client.get(video_url).status_code == 404
    assert client.get(f"/api/recordings/{rec['id']}/custom-subtitles").json()["items"] == []


def test_custom_subtitles_are_kept_per_generation(client, fake_transcription, monkeypatch):
    rec = _upload(client, "clip.wav")
    _wait(client, rec["id"])

    plans = iter(
        [
            _plan_json(),
            _plan_json().replace('"Host"', '"Speaker One"').replace('"Guest"', '"Speaker Two"'),
        ]
    )

    async def fake_chat(messages, model, json_mode=True):
        return next(plans)

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    first = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    ).json()
    second = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "cyan"}
    ).json()
    assert first["id"] != second["id"]
    assert first["styles"] == ["Host", "Guest"]
    assert second["styles"] == ["Speaker One", "Speaker Two"]

    listed = client.get(f"/api/recordings/{rec['id']}/custom-subtitles").json()["items"]
    assert [item["id"] for item in listed] == [first["id"], second["id"]]
    assert [item["instructions"] for item in listed] == ["yellow", "cyan"]
    assert all(item["has_video"] is False for item in listed)

    # Deleting one entry keeps the other.
    assert client.delete(
        f"/api/recordings/{rec['id']}/custom-subtitles/{first['id']}"
    ).status_code == 204
    listed = client.get(f"/api/recordings/{rec['id']}/custom-subtitles").json()["items"]
    assert [item["id"] for item in listed] == [second["id"]]


def test_rename_custom_subtitle(client, fake_transcription, monkeypatch):
    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])
    async def fake_chat(messages, model, json_mode=True):
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    created = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    ).json()
    assert created["name"] is None

    url = f"/api/recordings/{rec['id']}/custom-subtitles/{created['id']}"
    renamed = client.patch(url, json={"name": "  Interview style  "})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Interview style"

    listed = client.get(f"/api/recordings/{rec['id']}/custom-subtitles").json()["items"]
    assert listed[0]["name"] == "Interview style"
    assert client.patch(url, json={"name": "   "}).status_code in (400, 422)
    assert client.patch(
        f"/api/recordings/{rec['id']}/custom-subtitles/00000000-0000-0000-0000-000000000000",
        json={"name": "x"},
    ).status_code == 404


def test_apply_custom_subtitles_unknown_entry_returns_404(client, fake_transcription):
    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])
    response = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles/00000000-0000-0000-0000-000000000000/apply"
    )
    assert response.status_code == 404


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_apply_custom_subtitles_burns_audio_into_canvas_video(client, fake_transcription, monkeypatch):
    from config import settings

    rec = _upload(client, "clip.wav")
    _wait(client, rec["id"])
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
            "-c:a", "aac", str(settings.upload_dir / f"{rec['id']}.wav"),
        ],
        capture_output=True,
        check=True,
        timeout=120,
    )

    async def fake_chat(messages, model, json_mode=True):
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    entry = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    ).json()
    applied = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/apply"
    )
    assert applied.status_code == 200, applied.text
    output = settings.upload_dir / f"{rec['id']}.custom-{entry['id']}.mp4"
    assert output.exists()
    codec_types = _ffprobe_types(output)
    assert "video" in codec_types
    assert "audio" in codec_types
    assert "subtitle" not in codec_types
    stream = client.get(f"/api/recordings/{rec['id']}/custom-subtitles/{entry['id']}/video")
    assert stream.status_code == 200


def test_delete_recording_removes_custom_files(client, fake_transcription, monkeypatch):
    from config import settings

    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])

    async def fake_chat(messages, model, json_mode=True):
        return _plan_json()

    monkeypatch.setattr(analysis, "_chat", fake_chat)
    entry = client.post(
        f"/api/recordings/{rec['id']}/custom-subtitles", json={"instructions": "yellow"}
    ).json()
    custom_video = settings.upload_dir / f"{rec['id']}.custom-{entry['id']}.mp4"
    custom_video.write_bytes(b"fake")

    assert client.delete(f"/api/recordings/{rec['id']}").status_code == 204
    assert not custom_video.exists()
