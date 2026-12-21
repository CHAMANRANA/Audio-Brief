# AudioBrief backend

FastAPI backend for AudioTranscribe: uploads audio, transcribes with WhisperX
(optional speaker diarization), exports transcripts, generates AI analysis via
OpenRouter, and stores settings and encrypted API tokens in SQLite.

## Requirements

- Python 3.10 with a conda env named `whisperx` that has WhisperX, PyTorch,
  FastAPI, Uvicorn, Pydantic, httpx, python-multipart and python-dotenv
  installed (see `requirements.txt` for the extra packages).
- FFmpeg on `PATH` (used by WhisperX to decode audio).
- A CUDA GPU is optional; CPU works but is much slower.

## Setup

```bash
conda activate whisperx
pip install -r requirements.txt
cp .env.example .env
```

`cryptography` is required for encrypted token storage.

## Configuration

Settings come from `backend/.env` (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENROUTER_MODEL` | `openai/gpt-4o-mini` | Default model for analysis |
| `WHISPER_MODEL` | `medium` | Default Whisper model |
| `WHISPER_DEVICE` | `cuda` | Default device (`cuda`, `cuda:0`, `cpu`) |
| `WHISPER_COMPUTE_TYPE` | `float32` | Default compute type (`float32`, `float16`, `int8`) |
| `WHISPER_BATCH_SIZE` | `4` | Default batch size |
| `WHISPER_LANGUAGE` | empty (auto) | Default transcription language |
| `DATA_DIR` | `data` | SQLite database, uploads and secret key location |
| `AUDIOBRIEF_SECRET_KEY` | generated | Optional Fernet key for encrypting stored tokens |

The Hugging Face token and OpenRouter API key are **not** read from `.env`:
they are stored encrypted in the `secrets` table and managed from the
Configure page (or the `/api/secrets` endpoints). On startup, any legacy
`hf_token.txt` or `HF_TOKEN` / `OPENROUTER_API_KEY` lines in `.env` are moved
into encrypted storage and removed from the file. Set
`AUDIOBRIEF_SKIP_MIGRATION=1` to skip that step.

Runtime files live in `backend/data/` (gitignored):

- `audiobrief.db` — SQLite database (recordings, analyses, settings, secrets)
- `uploads/` — uploaded audio files
- `secret.key` — Fernet master key generated on first use

## Run

```bash
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

The API is served under `/api`; interactive docs are at
`http://127.0.0.1:8000/docs`. The frontend expects it at
`http://127.0.0.1:8000/api` (override with `VITE_API_URL`).

## Tests

```bash
cd backend
python -m pytest -q
```

Tests use a temporary data directory, mock WhisperX and OpenRouter, and never
call external services.

## API overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `POST` | `/api/recordings?diarize=` | Upload audio and queue transcription |
| `GET` | `/api/recordings` | List recordings (`search`, `limit`, `offset`) |
| `GET` | `/api/recordings/{id}` | Recording with transcript and status |
| `DELETE` | `/api/recordings/{id}` | Delete a recording and its upload |
| `PATCH` | `/api/recordings/{id}/speakers` | Rename speakers |
| `GET` | `/api/recordings/{id}/audio` | Stream the audio file |
| `GET` | `/api/recordings/{id}/subtitles.vtt` | WebVTT track for the video player (`offset_ms`, `speakers`) |
| `POST` | `/api/recordings/{id}/subtitles` | Inject subtitles into a video (`soft` track or `burn` in) |
| `GET` | `/api/recordings/{id}/subtitled` | Stream the subtitled MP4 (`download=true` to save) |
| `DELETE` | `/api/recordings/{id}/subtitles` | Remove the generated subtitled video |
| `GET` | `/api/recordings/{id}/export?format=` | Export `srt`, `vtt`, `ass`, `txt` or `md` |
| `GET` | `/api/recordings/{id}/analysis` | Cached analysis and talk time |
| `POST` | `/api/recordings/{id}/analysis` | Queue AI analysis |
| `GET` / `PUT` | `/api/settings` | App settings (model, language, compute) |
| `GET` | `/api/models` | OpenRouter model catalog |
| `GET` | `/api/secrets` | Masked token status |
| `PUT` / `DELETE` | `/api/secrets/{key}` | Save or clear `hf_token` / `openrouter_api_key` |
| `POST` | `/api/secrets/{key}/verify` | Check a saved token against its service |
| `GET` | `/api/system/devices` | Available compute devices (CUDA + CPU) |

## Notes

- Transcription and analysis run as background jobs in worker tasks started
  with the app; pending jobs are re-queued on restart.
- Changing the device, Whisper model or compute type clears the loaded models
  so the next job uses the new settings.
- CTranslate2 expects `cuda` plus a device index, so `cuda:0` is mapped to
  `device="cuda", device_index=0` internally.
