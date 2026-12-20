import threading
import time

from services import analysis as analysis_service
from services import transcription
from tests.conftest import fake_transcript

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


def _upload(client, name="meeting.wav", diarize=True):
    response = client.post(
        "/api/recordings",
        files={"file": (name, b"RIFF0000WAVEfmt ", "audio/wav")},
        params={"diarize": str(diarize).lower()},
    )
    assert response.status_code == 202, response.text
    return response.json()


def _wait(client, recording_id, statuses=("completed", "failed"), timeout=10.0):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = client.get(f"/api/recordings/{recording_id}").json()
        if last["status"] in statuses:
            return last
        time.sleep(0.05)
    raise AssertionError(f"timed out waiting for {statuses}, last={last}")


def test_upload_process_and_fetch(client, fake_transcription):
    created = _upload(client, "team sync.wav", diarize=True)
    assert created["status"] in ("queued", "processing")
    assert created["original_filename"] == "team sync.wav"
    assert created["file_type"] == "wav"
    assert created["diarize"] is True

    done = _wait(client, created["id"])
    assert done["status"] == "completed"
    assert done["stage"] == "done"
    assert done["language"] == "en"
    assert done["transcript"]["diarize"] is True
    assert len(done["transcript"]["segments"]) == 2
    assert done["transcript"]["segments"][0]["speaker"] == "SPEAKER_00"
    assert fake_transcription[-1]["diarize"] is True


def test_upload_rejects_bad_extension_and_empty_file(client, fake_transcription):
    bad = client.post("/api/recordings", files={"file": ("notes.exe", b"abc", "application/octet-stream")})
    assert bad.status_code == 400
    empty = client.post("/api/recordings", files={"file": ("empty.wav", b"", "audio/wav")})
    assert empty.status_code == 400


def test_failed_transcription_marks_recording_failed(client, monkeypatch):
    def boom(path, diarize, language=None, on_stage=None, **kwargs):
        raise RuntimeError("model exploded")

    monkeypatch.setattr(transcription, "run_transcription", boom)
    created = _upload(client, "broken.wav")
    done = _wait(client, created["id"])
    assert done["status"] == "failed"
    assert done["stage"] == "failed"
    assert "model exploded" in done["error_message"]


def test_speakers_patch_and_search(client, fake_transcription):
    created = _upload(client, "roadmap call.wav", diarize=True)
    _wait(client, created["id"])

    patched = client.patch(
        f"/api/recordings/{created['id']}/speakers",
        json={"speaker_names": {"SPEAKER_00": "Alice", "SPEAKER_01": "Bob"}},
    )
    assert patched.status_code == 200
    assert patched.json()["speaker_names"] == {"SPEAKER_00": "Alice", "SPEAKER_01": "Bob"}

    by_name = client.get("/api/recordings", params={"search": "alice"}).json()
    assert [i["id"] for i in by_name["items"]] == [created["id"]]

    by_label = client.get("/api/recordings", params={"search": "SPEAKER_01"}).json()
    assert [i["id"] for i in by_label["items"]] == [created["id"]]

    by_file = client.get("/api/recordings", params={"search": "roadmap"}).json()
    assert [i["id"] for i in by_file["items"]] == [created["id"]]

    none = client.get("/api/recordings", params={"search": "zzz-no-match"}).json()
    assert none["items"] == [] and none["total"] == 0


def test_processing_first_then_newest(client, monkeypatch):
    gate = threading.Event()

    def slow(path, diarize, language=None, on_stage=None, **kwargs):
        gate.wait(timeout=10)
        return fake_transcript(diarize)

    monkeypatch.setattr(transcription, "run_transcription", slow)
    first = _upload(client, "first.wav")
    second = _upload(client, "second.wav")

    listing = client.get("/api/recordings").json()
    names = [item["original_filename"] for item in listing["items"]]
    assert names == ["second.wav", "first.wav"]

    gate.set()
    _wait(client, first["id"])
    _wait(client, second["id"])

    third = _upload(client, "third.wav")
    _wait(client, third["id"])
    listing = client.get("/api/recordings").json()
    names = [item["original_filename"] for item in listing["items"]]
    assert names[:3] == ["third.wav", "second.wav", "first.wav"]


def test_audio_export_and_delete(client, fake_transcription):
    created = _upload(client, "export me.wav", diarize=True)
    _wait(client, created["id"])

    audio = client.get(f"/api/recordings/{created['id']}/audio")
    assert audio.status_code == 200
    assert audio.content.startswith(b"RIFF")

    download = client.get(f"/api/recordings/{created['id']}/audio", params={"download": "true"})
    assert "attachment" in download.headers.get("content-disposition", "")

    srt = client.get(f"/api/recordings/{created['id']}/export", params={"format": "srt"})
    assert srt.status_code == 200
    assert "SPEAKER_00 : Hello everyone welcome to the meeting." in srt.text
    assert "00:00:00,500 --> 00:00:02,500" in srt.text

    txt = client.get(f"/api/recordings/{created['id']}/export", params={"format": "txt"})
    assert txt.text == "SPEAKER_00: Hello everyone welcome to the meeting.\nSPEAKER_01: Thanks, let us review the roadmap today."

    bad = client.get(f"/api/recordings/{created['id']}/export", params={"format": "pdf"})
    assert bad.status_code == 400

    deleted = client.delete(f"/api/recordings/{created['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/recordings/{created['id']}").status_code == 404
    assert client.get(f"/api/recordings/{created['id']}/audio").status_code == 404


def test_analysis_flow_is_manual_and_cached(client, fake_transcription, monkeypatch):
    created = _upload(client, "analysis.wav", diarize=True)
    _wait(client, created["id"])

    calls = []

    async def fake_generate(transcript, model, chunk_chars=12000, speaker_names=None):
        calls.append(model)
        return VALID_RESULT

    monkeypatch.setattr(analysis_service, "generate_analysis", fake_generate)

    before = client.get(f"/api/recordings/{created['id']}/analysis").json()
    assert before["status"] == "none"
    assert calls == []  # nothing is generated automatically
    assert [t["speaker"] for t in before["talk_time"]] == ["SPEAKER_01", "SPEAKER_00"]

    started = client.post(f"/api/recordings/{created['id']}/analysis")
    assert started.status_code == 202
    assert started.json()["status"] in ("pending", "completed")

    deadline = time.time() + 10
    current = None
    while time.time() < deadline:
        current = client.get(f"/api/recordings/{created['id']}/analysis").json()
        if current["status"] == "completed":
            break
        time.sleep(0.05)
    assert current["status"] == "completed"
    assert current["result"]["short_summary"] == "A short summary."
    assert len(calls) == 1

    again = client.post(f"/api/recordings/{created['id']}/analysis").json()
    assert again["status"] == "completed"
    assert len(calls) == 1  # cached by transcript hash

    detail = client.get(f"/api/recordings/{created['id']}").json()
    assert detail["has_analysis"] is True
