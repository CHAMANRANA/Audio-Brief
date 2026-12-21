import shutil
import subprocess
import time
from pathlib import Path

import pytest

from config import ALLOWED_EXTENSIONS, media_kind
from services import video


def test_media_kind_detects_video_and_audio():
    assert media_kind("mp4") == "video"
    assert media_kind(".webm") == "video"
    assert media_kind("mkv") == "video"
    assert media_kind("wav") == "audio"
    assert media_kind("mp3") == "audio"
    assert media_kind(None) == "audio"


def test_video_extensions_are_allowed():
    for ext in (".mp4", ".webm", ".mov", ".mkv", ".m4v", ".avi"):
        assert ext in ALLOWED_EXTENSIONS


def _upload(client, name="clip.mp4", diarize=False):
    response = client.post(
        "/api/recordings",
        files={"file": (name, b"\x00\x00\x00\x18ftypmp42", "video/mp4")},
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


def test_recording_reports_media_kind(client, fake_transcription):
    video_rec = _upload(client, "clip.mp4")
    assert video_rec["media_kind"] == "video"
    audio_rec = _upload(client, "clip.wav")
    assert audio_rec["media_kind"] == "audio"


def test_player_subtitles_vtt(client, fake_transcription):
    rec = _upload(client)
    _wait(client, rec["id"])

    response = client.get(f"/api/recordings/{rec['id']}/subtitles.vtt")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/vtt")
    body = response.text
    assert body.startswith("WEBVTT")
    assert "SPEAKER_00 : Hello everyone welcome to the meeting." in body

    no_speakers = client.get(
        f"/api/recordings/{rec['id']}/subtitles.vtt", params={"speakers": "false"}
    ).text
    assert "Hello everyone welcome to the meeting." in no_speakers
    assert "SPEAKER_00 :" not in no_speakers

    zero = client.get(f"/api/recordings/{rec['id']}/subtitles.vtt", params={"offset_ms": 0}).text
    assert "00:00:00.000 --> 00:00:02.000" in zero
    default = client.get(f"/api/recordings/{rec['id']}/subtitles.vtt").text
    assert "00:00:00.500 --> 00:00:02.500" in default


def test_subtitles_require_transcript(client, fake_transcription, monkeypatch):
    rec = _upload(client)
    # Mark the recording completed without a transcript payload.
    from models import Recording

    async def _clear():
        await Recording.filter(id=rec["id"]).update(transcript=None)

    client.portal.call(_clear)
    response = client.post(f"/api/recordings/{rec['id']}/subtitles", json={"mode": "soft"})
    assert response.status_code == 409


def test_subtitles_reject_audio(client, fake_transcription):
    rec = _upload(client, "clip.wav")
    _wait(client, rec["id"])
    response = client.post(f"/api/recordings/{rec['id']}/subtitles", json={"mode": "soft"})
    assert response.status_code == 400
    assert "video" in response.json()["detail"]


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_soft_subtitle_injection_with_ffmpeg(client, fake_transcription, tmp_path):
    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])

    source = tmp_path / "source.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=3",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(source),
        ],
        capture_output=True,
        check=True,
        timeout=120,
    )
    from config import settings

    stored = settings.upload_dir / f"{rec['id']}.mp4"
    shutil.copyfile(source, stored)

    response = client.post(
        f"/api/recordings/{rec['id']}/subtitles", json={"mode": "soft", "format": "srt"}
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["mode"] == "soft"
    assert payload["format"] == "srt"
    assert payload["file_size"] > 0

    output = settings.upload_dir / f"{rec['id']}.subtitled.mp4"
    assert output.exists()
    assert video.has_subtitle_stream(output)

    stream = client.get(f"/api/recordings/{rec['id']}/subtitled")
    assert stream.status_code == 200
    assert stream.headers["content-type"] == "video/mp4"

    ranged = client.get(
        f"/api/recordings/{rec['id']}/subtitled", headers={"Range": "bytes=0-99"}
    )
    assert ranged.status_code == 206
    assert len(ranged.content) == 100

    assert client.delete(f"/api/recordings/{rec['id']}/subtitles").status_code == 204
    assert not output.exists()
    assert client.get(f"/api/recordings/{rec['id']}/subtitled").status_code == 404


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg not installed")
def test_burn_in_subtitles_with_ffmpeg(client, fake_transcription, tmp_path):
    rec = _upload(client, "clip.mp4")
    _wait(client, rec["id"])

    source = tmp_path / "source.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(source),
        ],
        capture_output=True,
        check=True,
        timeout=120,
    )
    from config import settings

    shutil.copyfile(source, settings.upload_dir / f"{rec['id']}.mp4")

    response = client.post(
        f"/api/recordings/{rec['id']}/subtitles", json={"mode": "burn", "format": "srt"}
    )
    assert response.status_code == 201, response.text
    output = settings.upload_dir / f"{rec['id']}.subtitled.mp4"
    assert output.exists() and output.stat().st_size > 0
    # Burned-in subtitles are part of the picture, so no subtitle stream exists.
    assert not video.has_subtitle_stream(output)


def test_subtitled_missing_file_returns_404(client, fake_transcription):
    rec = _upload(client)
    _wait(client, rec["id"])
    assert client.get(f"/api/recordings/{rec['id']}/subtitled").status_code == 404
