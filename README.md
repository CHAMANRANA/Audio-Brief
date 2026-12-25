<div align="center">
  <img src="frontend/public/favicon.svg" width="110" alt="AudioBrief logo" />
  <h1>AudioBrief</h1>
  <p><strong>Transcribe, diarize, subtitle and analyse audio and video — locally, with WhisperX and AI.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Python-3.10-3776AB?logo=python&logoColor=white" alt="Python 3.10" />
    <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/Tortoise_ORM-1.0-0f766e" alt="Tortoise ORM" />
    <img src="https://img.shields.io/badge/WhisperX-3.8-6b46c1" alt="WhisperX" />
    <img src="https://img.shields.io/badge/License-Apache_2.0-blue" alt="License Apache 2.0" />
  </p>
</div>

---

AudioBrief is a local web app for audio and video recordings. Upload a file, and it
transcribes it with [WhisperX](https://github.com/m-bain/whisperX), separates speakers
with pyannote diarization, lets you review and edit the transcript, export subtitles
(SRT, VTT, ASS, TXT, MD), inject subtitles into video, generate AI-formatted custom
subtitles, and produce an AI analysis of the recording.

Everything runs on your machine. The only external services are Hugging Face (for the
diarization models) and OpenRouter (for the AI features, optional).

## Features

- **Upload audio or video** — MP3, WAV, OGG, M4A, FLAC, AAC, OPUS, WMA, AIFF, MP4, WEBM, MOV, MKV, M4V, AVI — by browsing or drag and drop.
- **Transcription** with WhisperX (word-level alignment) and **speaker diarization** with pyannote.
- **Background jobs** with live status: queued → transcribing → aligning → diarizing → completed.
- **Transcript review** — rename speakers, search, click a segment to seek, active segment highlighting.
- **Players** — waveform audio player and a Vidstack video player with synced captions.
- **View audio as video** — pack an audio recording into a black-canvas MP4 with subtitles.
- **Subtitles** — add a soft subtitle track or burn subtitles into a video; generate **custom AI-formatted ASS subtitles** (per-speaker styles described in plain language), stored per generation, renameable and selectable next to the original.
- **Save subtitle** — TXT, MD, SRT, VTT, ASS, plus each custom ASS file.
- **AI analysis** (OpenRouter) — short and detailed summary, key points, topics, decisions, action items, speaker-wise analysis and talk time.
- **Identify speakers** — suggested speaker names from the transcript.
- **History** — search by file name or speaker, play, download, save, delete.
- **Configure** — encrypted API tokens, compute device and Whisper settings, analysis model, theme (light / dark / system).

## Tech stack

| Layer | Technology |
| --- | --- |
| Backend | FastAPI, Tortoise ORM, SQLite, WhisperX, pyannote, FFmpeg |
| Frontend | React 19, TypeScript, Vite, Bootstrap 5, Jotai, Vidstack, react-modern-audio-player |
| AI | OpenRouter (analysis, speaker identification, custom subtitle styling) |

## Prerequisites

- **Miniconda** (or Anaconda) — the only supported install method on Windows, macOS and Linux.
- **FFmpeg** — installed with conda in the steps below.
- **Bun** — the frontend package manager.
- **Hugging Face account** — required for speaker diarization (gated pyannote models).
- **OpenRouter API key** — optional; required for the Analysis tab, Identify speakers and Custom subtitle.
- An NVIDIA GPU is optional. CPU works, but it is much slower.

## Installation

All commands below are run in a terminal (PowerShell or Command Prompt on Windows, Terminal on macOS/Linux).

### 1. Install Miniconda

Download and install Miniconda for your operating system from the official guide:
<https://www.anaconda.com/docs/getting-started/miniconda/install>

After installing, open a **new** terminal so the `conda` command is available.

### 2. Create the conda environment

```bash
conda create -n whisperx python=3.10 -y
conda activate whisperx
```

### 3. Install WhisperX and FFmpeg

Install WhisperX and its audio/video dependency first:

```bash
pip install whisperx
pip install requests
conda install -c conda-forge ffmpeg -y
pip install -r backend/requirements.txt
```

### 4. Install the PyTorch, torchvision and CUDA stack

Pick one line for your machine. Use the NVIDIA CUDA build if you have a compatible NVIDIA GPU:

```bash
# Windows / Linux with an NVIDIA GPU (CUDA 12.1)
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121

# macOS (Apple Silicon or Intel)
pip install torch torchvision torchaudio

# Windows / Linux, CPU only
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
```

Installing PyTorch after WhisperX ensures this section can explicitly add the CUDA, CPU or macOS build required by AudioBrief. The NVIDIA build includes the PyTorch CUDA runtime in the wheel; a system CUDA Toolkit is not normally required.

Verify the installation:

```bash
python -c "import whisperx; print('WhisperX OK')"
python -c "import torch; print('CUDA available:', torch.cuda.is_available())"
```

`CUDA available: False` is fine if you are using the CPU build or macOS — select `cpu` in Configure later.

### 5. Set up Hugging Face

Speaker diarization uses **gated models** on Hugging Face, so you need an account, an access token and access to the models.

1. **Create an account** at <https://huggingface.co/join> (if you do not have one).
2. **Create an access token** at <https://huggingface.co/settings/tokens>:
   - Click **New token**.
   - Give it a name (for example `audiobrief`) and choose the **Read** role — or a fine-grained token with *"Read access to contents of all public gated repos you can access"*.
   - Click **Create token** and copy the value (it starts with `hf_`). Keep it private.
3. **Accept the model licenses.** While logged in, open each page below and click **Agree and access repository**:

   | Model | Link |
   | --- | --- |
   | Speaker Diarization Community 1 (used by WhisperX 3.8+) | <https://huggingface.co/pyannote/speaker-diarization-community-1> |
   | Speaker Diarization 3.1 (older WhisperX) | <https://huggingface.co/pyannote/speaker-diarization-3.1> |
   | Segmentation 3.0 | <https://huggingface.co/pyannote/segmentation-3.0> |

   On a gated model page you will see the access notice below — after accepting, it changes to **"You have been granted access to this model"**.

   ![Hugging Face gated model page](docs/images/hf-gated-model.png)

4. **Paste the token into AudioBrief** — open the app's **Configure → API tokens → Hugging Face token**, click **Save**, then **Check**. It should say *"Valid — signed in as &lt;your username&gt;"* and confirm access to the diarization model. The token is stored encrypted in the local database; you do not need to put it in any file.

> Optional: `huggingface-cli login` inside the `whisperx` environment also works, but AudioBrief reads the token from Configure, so it is not required.

### 6. Install Bun and the frontend dependencies

Install Bun from <https://bun.sh/docs/installation>:

```bash
# Windows (PowerShell)
powershell -c "irm bun.sh/install.ps1 | iex"

# macOS / Linux
curl -fsSL https://bun.sh/install | bash
```

Open a new terminal, check `bun --version`, then install the frontend packages:

```bash
cd frontend
bun install
```

## Run the app

Start the backend in one terminal:

```bash
conda activate whisperx
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Start the frontend in a second terminal:

```bash
cd frontend
bun run dev
```

Open <http://localhost:5173> in your browser. The backend API is at
<http://127.0.0.1:8000/api> (interactive docs at <http://127.0.0.1:8000/docs>).

On first start the backend creates `backend/data/` with the SQLite database
(`audiobrief.db`), the uploads folder and the encryption key (`secret.key`).
`backend/.env` is optional — copy `backend/.env.example` to `backend/.env` only if you
want to change defaults such as the Whisper model or data directory.

## First-time configuration

Open **Configure** in the app:

![Configure page](docs/images/configure-page.png)

1. **API tokens** — paste your Hugging Face token and click **Save**, then **Check**. Do the same for your OpenRouter API key (create one at <https://openrouter.ai/keys>).
2. **Compute** — choose the compute device (`cuda:0` for an NVIDIA GPU, `cpu` otherwise), the Whisper model (`tiny` is fastest, `medium` is the default, `large-v3` is the most accurate), compute type and batch size.
3. **Analysis** — pick an OpenRouter model (searchable) and the chunk size used for long transcripts.
4. **Transcription** — language (Auto detect by default) and the default mode (Transcribe or Diarize).
5. **Appearance** — light, dark or system theme.

## Using AudioBrief

- **Dashboard** — drop an audio or video file onto the upload panel (or click **Browse Files**), choose **Transcribe** or **Diarize**, and watch the live status. Recent recordings are listed below.
- **Result page** — play the recording, review the transcript, rename speakers, search, click a segment to seek, and use **Save subtitle**, **View as video** (for audio), **Subtitles** (original or custom), **Custom subtitle**, **Identify speakers** and the **Analysis** tab.
- **History** — all recordings with search by file name or speaker, play, download, save subtitle and delete.
- **Configure** — tokens, model and compute settings, theme.

## Troubleshooting

| Problem | Cause / fix |
| --- | --- |
| `'NoneType' object has no attribute 'to'` | Hugging Face authentication failed. Accept the pyannote model licenses and use **Configure → Check** to verify the token. |
| `ModuleNotFoundError: No module named 'requests'` | Run `pip install requests` inside the `whisperx` environment. |
| `weights_only` or pickle errors | The backend applies the PyTorch 2.6+ compatibility patch automatically — run the app through `uvicorn main:app`, not the WhisperX CLI directly. |
| `nvrtc: error: failed to open nvrtc-builtins64_124.dll` | Make sure you ran `conda activate whisperx` before starting the backend. |
| `ffmpeg` not found | Run `conda install -c conda-forge ffmpeg -y` inside the `whisperx` environment. |
| `CUDA available: False` | You installed the CPU build of PyTorch, or the GPU drivers are missing. Reinstall PyTorch with the CUDA index URL, or select `cpu` in Configure. |
| First transcription is very slow | Models are downloaded on first use (several GB). Later runs are much faster. |
| Port 8000 already in use | Start the backend on another port (`--port 8001`) and set `VITE_API_URL=http://127.0.0.1:8001/api` in `frontend/.env`. |
| `symlinks not supported` warning | Harmless Windows warning; the backend suppresses it. |
| `torchaudio._backend.list_audio_backends deprecated` / `Model was trained with pyannote.audio 0.0.1` | Harmless warnings. |

## Project structure

```
backend/            FastAPI API, Tortoise ORM models, WhisperX pipeline, FFmpeg subtitle tools
  routers/          recordings, analysis, AI tools, settings, secrets, models, system
  services/         transcription, jobs, analysis, exports, video, secrets, talk time
  tests/            pytest suite (mocked WhisperX / OpenRouter)
  data/             SQLite database, uploads, encryption key (created at runtime, gitignored)
frontend/           React + TypeScript + Vite app
  src/pages/        Dashboard, History, Result, Configure
  src/components/   players, transcript, subtitles, analysis, uploader, tables
docs/images/        screenshots used in this README
```

## Tests

```bash
# Backend
conda activate whisperx
cd backend
python -m pytest -q

# Frontend
cd frontend
bun run lint
bun run build
```

## License

Apache License 2.0 — see [backend/LICENSE](backend/LICENSE).
