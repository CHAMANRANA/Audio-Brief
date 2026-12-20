import time

from services import transcription


def test_settings_include_compute_fields(client):
    data = client.get("/api/settings").json()
    for key in ("device", "whisper_model", "compute_type", "batch_size"):
        assert key in data
    assert data["whisper_model"] in ("tiny", "base", "small", "medium", "large-v3")
    assert data["compute_type"] in ("float32", "float16", "int8")
    assert 1 <= data["batch_size"] <= 16


def test_settings_update_compute_fields(client):
    response = client.put(
        "/api/settings",
        json={
            "device": "cpu",
            "whisper_model": "small",
            "compute_type": "int8",
            "batch_size": 8,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["device"] == "cpu"
    assert data["whisper_model"] == "small"
    assert data["compute_type"] == "int8"
    assert data["batch_size"] == 8

    reloaded = client.get("/api/settings").json()
    assert reloaded["device"] == "cpu"
    assert reloaded["whisper_model"] == "small"


def test_settings_validation_rejects_bad_values(client):
    assert client.put("/api/settings", json={"whisper_model": "huge"}).status_code == 422
    assert client.put("/api/settings", json={"compute_type": "float64"}).status_code == 422
    assert client.put("/api/settings", json={"batch_size": 0}).status_code == 422
    assert client.put("/api/settings", json={"batch_size": 99}).status_code == 422


def test_settings_change_clears_model_cache_only_for_compute_fields(client, monkeypatch):
    calls = []
    monkeypatch.setattr(transcription, "clear_model_cache", lambda: calls.append(1))

    client.put("/api/settings", json={"language": "en", "chunk_chars": 15000})
    assert calls == []

    client.put("/api/settings", json={"device": "cpu"})
    assert len(calls) == 1

    client.put("/api/settings", json={"whisper_model": "small"})
    assert len(calls) == 2

    client.put("/api/settings", json={"compute_type": "int8"})
    assert len(calls) == 3

    client.put("/api/settings", json={"device": "cpu"})
    assert len(calls) == 3


def test_devices_endpoint_lists_cpu(client):
    response = client.get("/api/system/devices")
    assert response.status_code == 200
    devices = response.json()["devices"]
    assert any(d["id"] == "cpu" and d["type"] == "cpu" for d in devices)
    for device in devices:
        assert set(device) == {"id", "name", "type", "memory_gb"}


def _upload(client, name, diarize):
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


def test_diarize_without_hf_token_fails_with_clear_message(client, fake_transcription):
    client.delete("/api/secrets/hf_token")
    created = _upload(client, "no-token.wav", diarize=True)
    done = _wait(client, created["id"])
    assert done["status"] == "failed"
    assert "Hugging Face token is not configured" in done["error_message"]
    assert fake_transcription == []


def test_transcribe_without_hf_token_still_completes(client, fake_transcription):
    client.delete("/api/secrets/hf_token")
    created = _upload(client, "no-token-plain.wav", diarize=False)
    done = _wait(client, created["id"])
    assert done["status"] == "completed"
    assert done["transcript"]["diarize"] is False
    assert fake_transcription[-1]["hf_token"] is None


def test_job_passes_stored_token_and_compute_settings(client, fake_transcription):
    client.put(
        "/api/settings",
        json={"device": "cpu", "whisper_model": "small", "compute_type": "int8", "batch_size": 2},
    )
    created = _upload(client, "with-token.wav", diarize=True)
    done = _wait(client, created["id"])
    assert done["status"] == "completed"
    call = fake_transcription[-1]
    assert call["hf_token"] == "hf_test_token_1234567890"
    assert call["device"] == "cpu"
    assert call["model_name"] == "small"
    assert call["compute_type"] == "int8"
    assert call["batch_size"] == 2
