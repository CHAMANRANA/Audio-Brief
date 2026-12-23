import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

# Use an isolated data directory for the test session (before config is imported).
_TEST_DATA_DIR = tempfile.mkdtemp(prefix="audiobrief-test-")
os.environ["DATA_DIR"] = _TEST_DATA_DIR
# Never touch the real backend/.env or hf_token.txt during tests.
os.environ["AUDIOBRIEF_SKIP_MIGRATION"] = "1"

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402
from services import transcription  # noqa: E402


def fake_transcript(diarize: bool = True) -> dict:
    return {
        "language": "en",
        "diarize": diarize,
        "segments": [
            {
                "start": 0.0,
                "end": 2.0,
                "speaker": "SPEAKER_00",
                "text": "Hello everyone welcome to the meeting.",
                "words": [
                    {"word": "Hello", "start": 0.0, "end": 0.4, "score": 0.9, "speaker": "SPEAKER_00"},
                    {"word": "everyone", "start": 0.4, "end": 0.9, "score": 0.9, "speaker": "SPEAKER_00"},
                    {"word": "welcome", "start": 0.9, "end": 1.3, "score": 0.9, "speaker": "SPEAKER_00"},
                    {"word": "to", "start": 1.3, "end": 1.5, "score": 0.9, "speaker": "SPEAKER_00"},
                    {"word": "the", "start": 1.5, "end": 1.7, "score": 0.9, "speaker": "SPEAKER_00"},
                    {"word": "meeting.", "start": 1.7, "end": 2.0, "score": 0.9, "speaker": "SPEAKER_00"},
                ],
            },
            {
                "start": 2.0,
                "end": 5.0,
                "speaker": "SPEAKER_01",
                "text": "Thanks, let us review the roadmap today.",
                "words": [
                    {"word": "Thanks,", "start": 2.0, "end": 2.4, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "let", "start": 2.4, "end": 2.6, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "us", "start": 2.6, "end": 2.8, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "review", "start": 2.8, "end": 3.3, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "the", "start": 3.3, "end": 3.5, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "roadmap", "start": 3.5, "end": 4.2, "score": 0.9, "speaker": "SPEAKER_01"},
                    {"word": "today.", "start": 4.2, "end": 5.0, "score": 0.9, "speaker": "SPEAKER_01"},
                ],
            },
        ],
    }


@pytest.fixture()
def fake_transcription(monkeypatch):
    calls = []

    def _fake(path, diarize, language=None, on_stage=None, **kwargs):
        calls.append({"path": path, "diarize": diarize, "language": language, **kwargs})
        if on_stage:
            on_stage("transcribing")
            on_stage("aligning")
            if diarize:
                on_stage("diarizing")
        return fake_transcript(diarize)

    monkeypatch.setattr(transcription, "run_transcription", _fake)
    return calls


async def _wipe_db() -> None:
    from models import Analysis, CustomSubtitle, Recording, Secret, Setting, SubtitleExport
    from config import settings

    await Analysis.all().delete()
    await CustomSubtitle.all().delete()
    await SubtitleExport.all().delete()
    await Recording.all().delete()
    await Secret.all().delete()
    await Setting.all().delete()
    for path in settings.upload_dir.glob("*"):
        path.unlink(missing_ok=True)


async def _seed_secrets() -> None:
    from services.secrets import set_secret

    await set_secret("hf_token", "hf_test_token_1234567890")
    await set_secret("openrouter_api_key", "sk-or-test-key-1234567890")


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        test_client.portal.call(_wipe_db)
        test_client.portal.call(_seed_secrets)
        yield test_client
        test_client.portal.call(_wipe_db)
