# AudioBrief backend

FastAPI backend for AudioBrief: uploads audio and video, transcribes with
WhisperX (optional speaker diarization), exports transcripts and subtitles,
injects subtitles into video (soft track, burn-in, black-canvas video for
audio), generates custom AI-formatted ASS subtitles and speaker-name
suggestions, produces AI analysis via OpenRouter, and stores settings and
encrypted API tokens in SQLite (Tortoise ORM).

For the full installation guide (Miniconda, PyTorch, WhisperX, Hugging Face
access, Bun and the frontend) see the [root README](../README.md).

## Requirements

- Python 3.10 with a conda env named `whisperx` that has WhisperX and PyTorch
  installed (see the root README). The API packages are listed in
  `requirements.txt`.
- FFmpeg on `PATH` (or installed with conda in the `whisperx` env) — used by
  WhisperX to decode audio and by the subtitle/video tools (muxing, burn-in,
  canvas video).
- A CUDA GPU is optional; CPU works but is much slower.

## Setup

```bash
conda activate whisperx
pip install -r requirements.txt
cp .env.example .env   # optional, only to change defaults
```

`cryptography` (in `requirements.txt`) is required for encrypted token storage.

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

- `audiobrief.db` — SQLite database (recordings, analyses, custom subtitles,
  subtitle exports, settings, secrets)
- `uploads/` — uploaded audio/video files plus derived files
  (`{id}.subtitled.mp4`, `{id}.canvas.mp4`, `{id}.custom-{subtitle_id}.mp4`,
  `{id}.{subtitle_id}.ass`)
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
| `POST` | `/api/recordings?diarize=` | Upload audio or video and queue transcription |
| `GET` | `/api/recordings` | List recordings (`search`, `limit`, `offset`) |
| `GET` | `/api/recordings/{id}` | Recording with transcript, status and `media_kind` |
| `DELETE` | `/api/recordings/{id}` | Delete a recording and all its derived files |
| `PATCH` | `/api/recordings/{id}/speakers` | Rename speakers |
| `GET` | `/api/recordings/{id}/audio` | Stream the uploaded media (`download=true` to save) |
| `GET` | `/api/recordings/{id}/subtitles.vtt` | WebVTT track for the video player (`offset_ms`, `speakers`) |
| `POST` | `/api/recordings/{id}/subtitles` | Inject subtitles into a video (`soft` track or `burn` in) |
| `GET` | `/api/recordings/{id}/subtitled` | Stream the subtitled MP4 (`download=true` to save) |
| `DELETE` | `/api/recordings/{id}/subtitles` | Remove the generated subtitled video |
| `POST` / `GET` / `DELETE` | `/api/recordings/{id}/canvas-video` | Pack an audio recording into a black-canvas MP4 with soft subtitles |
| `GET` | `/api/recordings/{id}/export?format=` | Export `srt`, `vtt`, `ass`, `txt` or `md` |
| `POST` | `/api/recordings/{id}/custom-subtitles` | Generate a custom-styled ASS subtitle via OpenRouter (stored per generation) |
| `GET` | `/api/recordings/{id}/custom-subtitles` | List every generated custom subtitle |
| `POST` | `/api/recordings/{id}/custom-subtitles/{subtitle_id}/apply` | Burn a custom subtitle into the video (or a black canvas for audio) |
| `GET` | `/api/recordings/{id}/custom-subtitles/{subtitle_id}/video` | Stream the burned video (`download=true` to save) |
| `GET` | `/api/recordings/{id}/custom-subtitles/{subtitle_id}/ass` | Download the custom `.ass` file |
| `PATCH` | `/api/recordings/{id}/custom-subtitles/{subtitle_id}` | Rename a custom subtitle |
| `DELETE` | `/api/recordings/{id}/custom-subtitles/{subtitle_id}` | Delete a custom subtitle and its video |
| `POST` | `/api/recordings/{id}/identify-speakers` | Suggest speaker names from the transcript |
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
- Video and audio files are accepted (`mp4`, `webm`, `mov`, `mkv`, `m4v`, `avi`
  and the audio formats); `media_kind` on a recording tells the frontend which
  player to use.
- Custom subtitles are generated as an ASS style plan from OpenRouter and
  applied to the original cues by the backend, so text and timings never
  change. Every generation is stored in the `custom_subtitles` table.
- Subtitle injection and canvas videos are written as derived MP4 files next
  to the upload; the original file is never modified.
- The diarization token check verifies access to
  `pyannote/speaker-diarization-community-1`, the model WhisperX 3.8+ loads.
