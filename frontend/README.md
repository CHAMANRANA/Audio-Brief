# AudioBrief frontend

React 19 + TypeScript + Vite single-page app for AudioBrief. It talks to the
FastAPI backend in `../backend` and provides the Dashboard (upload, drag and
drop, preview), History, Result (transcript, players, subtitles, analysis) and
Configure pages.

For the full installation guide (Miniconda, WhisperX, Hugging Face access,
Bun) see the [root README](../README.md).

## Requirements

- [Bun](https://bun.sh/docs/installation) — package manager and script runner.
- The backend running at `http://127.0.0.1:8000` (see `../backend/README.md`).

## Setup

```bash
cd frontend
bun install
```

## Run

```bash
bun run dev
```

Open <http://localhost:5173>.

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start the Vite dev server with hot reload |
| `bun run build` | Type-check (`tsc -b`) and build to `dist/` |
| `bun run preview` | Serve the production build locally |
| `bun run lint` | Run ESLint |

## Environment variables

Optional — set them in `frontend/.env`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | `http://127.0.0.1:8000/api` | Backend API base URL (change if the backend runs on another port) |
| `VITE_USE_FIXTURE` | `false` | `true` loads the bundled sample transcript from `src/fixtures/` instead of the backend, for UI work without a server |

## Structure

```
src/
  pages/        Dashboard, History, Result, Configure
  components/   uploader, audio/video players, transcript, subtitle tools,
                analysis panel, API token cards, recordings table, navbar
  api/          axios client and endpoint helpers
  atoms/        Jotai state (player, speakers, options)
  hooks/        useRecordings, useColorScheme
  utils/        theme, languages, time formatting, confirm toast, status helpers
  css/          player, video player and uploader styles
  fixtures/     sample transcript used when VITE_USE_FIXTURE=true
```

## Notes

- Theme (light / dark / system) is stored in `localStorage` under
  `audiobrief-theme` and applied to `<html data-bs-theme>`; Bootstrap 5.3 with
  `bootstrap-auto-dark-mode` handles the system mode.
- The video player is [Vidstack](https://www.vidstack.io/) (`@vidstack/react`);
  audio uses `react-modern-audio-player`.
- The selected audio file is kept in browser storage (`idb-keyval`) so it
  survives a page reload.
