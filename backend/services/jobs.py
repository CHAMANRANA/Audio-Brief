import asyncio
from datetime import datetime, timezone

from config import settings
from models import Analysis, Recording
from services import analysis as analysis_service
from services import transcription
from services.app_settings import get_app_settings
from services.secrets import get_secret


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class JobManager:
    """One transcription worker (GPU is shared) + one analysis worker (remote LLM)."""

    def __init__(self) -> None:
        # Queues are created in start() so they bind to the running event loop.
        self.transcription_queue: asyncio.Queue[str] | None = None
        self.analysis_queue: asyncio.Queue[tuple[str, str, str]] | None = None
        self.analysis_pending: set[str] = set()
        self.analysis_errors: dict[str, str] = {}
        self._tasks: list[asyncio.Task] = []

    async def start(self) -> None:
        self.transcription_queue = asyncio.Queue()
        self.analysis_queue = asyncio.Queue()
        self._tasks = [
            asyncio.create_task(self._transcription_worker(), name="transcription-worker"),
            asyncio.create_task(self._analysis_worker(), name="analysis-worker"),
        ]
        await self._requeue_pending()

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        self.transcription_queue = None
        self.analysis_queue = None

    async def _requeue_pending(self) -> None:
        pending = await Recording.filter(status__in=["queued", "processing"]).all()
        for rec in pending:
            rec.status = "queued"
            rec.stage = "queued"
            await rec.save(update_fields=["status", "stage", "updated_at"])
            self.transcription_queue.put_nowait(str(rec.id))

    def enqueue_transcription(self, recording_id: str) -> None:
        if self.transcription_queue is not None:
            self.transcription_queue.put_nowait(str(recording_id))

    def enqueue_analysis(self, recording_id: str, model: str, transcript_hash: str) -> None:
        if self.analysis_queue is None:
            return
        self.analysis_errors.pop(recording_id, None)
        self.analysis_pending.add(recording_id)
        self.analysis_queue.put_nowait((recording_id, model, transcript_hash))

    async def _transcription_worker(self) -> None:
        queue = self.transcription_queue
        assert queue is not None
        while True:
            recording_id = await queue.get()
            try:
                await self._process_transcription(recording_id)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                await self._mark_failed(recording_id, exc)
            finally:
                queue.task_done()

    async def _set_stage(self, recording_id: str, stage: str) -> None:
        rec = await Recording.get_or_none(id=recording_id)
        if rec is not None:
            rec.stage = stage
            await rec.save(update_fields=["stage", "updated_at"])

    async def _mark_failed(self, recording_id: str, exc: Exception) -> None:
        rec = await Recording.get_or_none(id=recording_id)
        if rec is not None:
            rec.status = "failed"
            rec.stage = "failed"
            rec.error_message = str(exc) or exc.__class__.__name__
            await rec.save()

    async def _process_transcription(self, recording_id: str) -> None:
        rec = await Recording.get_or_none(id=recording_id)
        if rec is None:
            return
        rec.status = "processing"
        rec.stage = "transcribing"
        rec.error_message = None
        await rec.save()

        loop = asyncio.get_running_loop()

        def on_stage(stage: str) -> None:
            asyncio.run_coroutine_threadsafe(self._set_stage(recording_id, stage), loop)

        app_settings = await get_app_settings()
        language = app_settings.get("language") or "auto"
        language = None if language == "auto" else language

        path = settings.upload_dir / rec.stored_filename
        if not path.exists():
            raise FileNotFoundError(f"Audio file is missing: {rec.stored_filename}")

        hf_token = None
        if rec.diarize:
            hf_token = await get_secret("hf_token")
            if not hf_token:
                raise RuntimeError(
                    "Hugging Face token is not configured. Add it in Configure > API tokens "
                    "to use diarization."
                )

        transcript = await asyncio.to_thread(
            transcription.run_transcription,
            str(path),
            rec.diarize,
            language,
            on_stage,
            device=app_settings.get("device") or settings.whisper_device,
            model_name=app_settings.get("whisper_model") or settings.whisper_model,
            compute_type=app_settings.get("compute_type") or settings.whisper_compute_type,
            batch_size=int(app_settings.get("batch_size") or settings.whisper_batch_size),
            hf_token=hf_token,
        )

        rec = await Recording.get(id=recording_id)
        rec.transcript = transcript
        rec.language = transcript.get("language")
        rec.status = "completed"
        rec.stage = "done"
        rec.completed_at = _utcnow()
        rec.error_message = None
        await rec.save()

    async def _analysis_worker(self) -> None:
        queue = self.analysis_queue
        assert queue is not None
        while True:
            recording_id, model, transcript_hash = await queue.get()
            try:
                await self._process_analysis(recording_id, model, transcript_hash)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.analysis_errors[recording_id] = str(exc) or exc.__class__.__name__
            finally:
                self.analysis_pending.discard(recording_id)
                queue.task_done()

    async def _process_analysis(self, recording_id: str, model: str, transcript_hash: str) -> None:
        rec = await Recording.get_or_none(id=recording_id)
        if rec is None or not rec.transcript:
            raise ValueError("Recording has no transcript")
        existing = await Analysis.get_or_none(
            recording_id=recording_id, kind="overview", transcript_hash=transcript_hash
        )
        if existing is not None:
            return
        app_settings = await get_app_settings()
        result = await analysis_service.generate_analysis(
            rec.transcript,
            model,
            int(app_settings.get("chunk_chars", 12000)),
            rec.speaker_names,
        )
        await Analysis.update_or_create(
            defaults={"result": result, "model": model},
            recording_id=recording_id,
            kind="overview",
            transcript_hash=transcript_hash,
        )


job_manager = JobManager()
