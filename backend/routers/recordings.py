import mimetypes
import shutil
import subprocess
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response

from config import ALLOWED_EXTENSIONS, settings
from models import Analysis, Recording
from schemas import (
    RecordingDetail,
    RecordingList,
    RecordingSummary,
    SpeakerNamesUpdate,
    Transcript,
)
from services import exports
from services.jobs import job_manager

router = APIRouter(prefix="/recordings", tags=["recordings"])


def _probe_duration(path: Path) -> float | None:
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        value = result.stdout.strip()
        return float(value) if value else None
    except Exception:
        return None


def _summary(rec: Recording, has_analysis: bool = False) -> RecordingSummary:
    return RecordingSummary(
        id=rec.id,
        original_filename=rec.original_filename,
        file_type=rec.file_type,
        file_size=rec.file_size,
        duration_seconds=rec.duration_seconds,
        language=rec.language,
        diarize=rec.diarize,
        status=rec.status,
        stage=rec.stage,
        error_message=rec.error_message,
        speaker_names=rec.speaker_names,
        has_analysis=has_analysis,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
        completed_at=rec.completed_at,
    )


def _detail(rec: Recording, has_analysis: bool = False) -> RecordingDetail:
    data = _summary(rec, has_analysis).model_dump()
    data["transcript"] = Transcript.model_validate(rec.transcript) if rec.transcript else None
    return RecordingDetail(**data)


async def _get_recording(recording_id: UUID) -> Recording:
    rec = await Recording.get_or_none(id=recording_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    return rec


@router.post("", response_model=RecordingDetail, status_code=202)
async def create_recording(file: UploadFile = File(...), diarize: bool = Query(False)):
    original = Path(file.filename or "audio").name
    ext = Path(original).suffix.lower() or ".wav"
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type {ext}. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    recording_id = uuid4()
    stored = f"{recording_id}{ext}"
    dest = settings.upload_dir / stored
    with dest.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    size = dest.stat().st_size
    if size == 0:
        dest.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    duration = _probe_duration(dest)
    rec = await Recording.create(
        id=recording_id,
        original_filename=original,
        stored_filename=stored,
        file_type=ext.lstrip("."),
        file_size=size,
        duration_seconds=duration,
        diarize=diarize,
        status="queued",
        stage="queued",
    )
    job_manager.enqueue_transcription(str(rec.id))
    return _detail(rec)


@router.get("", response_model=RecordingList)
async def list_recordings(
    search: str = Query(""),
    limit: int = Query(10, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    recordings = await Recording.all().order_by("-created_at")
    analyzed_ids = {
        str(rid) for rid in await Analysis.all().values_list("recording_id", flat=True)
    }
    needle = search.strip().lower()

    def matches(rec: Recording) -> bool:
        if not needle:
            return True
        if needle in rec.original_filename.lower():
            return True
        names = rec.speaker_names or {}
        for key, value in names.items():
            if needle in str(key).lower() or needle in str(value).lower():
                return True
        for seg in (rec.transcript or {}).get("segments") or []:
            speaker = seg.get("speaker") or ""
            display = names.get(speaker, speaker)
            if needle in speaker.lower() or needle in str(display).lower():
                return True
        return False

    filtered = [rec for rec in recordings if matches(rec)]

    def sort_key(rec: Recording):
        processing = rec.status in ("queued", "processing")
        return (0 if processing else 1, -rec.created_at.timestamp())

    filtered.sort(key=sort_key)
    total = len(filtered)
    page = filtered[offset : offset + limit]
    return RecordingList(
        items=[_summary(rec, str(rec.id) in analyzed_ids) for rec in page],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/{recording_id}", response_model=RecordingDetail)
async def get_recording(recording_id: UUID):
    rec = await _get_recording(recording_id)
    has_analysis = await Analysis.exists(recording_id=recording_id)
    return _detail(rec, has_analysis)


@router.delete("/{recording_id}", status_code=204)
async def delete_recording(recording_id: UUID):
    rec = await _get_recording(recording_id)
    stored = rec.stored_filename
    await Analysis.filter(recording_id=recording_id).delete()
    await rec.delete()
    (settings.upload_dir / stored).unlink(missing_ok=True)
    return Response(status_code=204)


@router.patch("/{recording_id}/speakers", response_model=RecordingDetail)
async def update_speakers(recording_id: UUID, payload: SpeakerNamesUpdate):
    rec = await _get_recording(recording_id)
    cleaned = {
        str(key).strip(): str(value).strip()
        for key, value in payload.speaker_names.items()
        if str(key).strip() and str(value).strip()
    }
    rec.speaker_names = cleaned
    await rec.save()
    has_analysis = await Analysis.exists(recording_id=recording_id)
    return _detail(rec, has_analysis)


@router.get("/{recording_id}/audio")
async def get_audio(recording_id: UUID, download: bool = Query(False)):
    rec = await _get_recording(recording_id)
    path = settings.upload_dir / rec.stored_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    media_type = mimetypes.guess_type(rec.original_filename)[0] or "application/octet-stream"
    if download:
        return FileResponse(path, media_type=media_type, filename=rec.original_filename)
    return FileResponse(path, media_type=media_type)


@router.get("/{recording_id}/export")
async def export_recording(recording_id: UUID, format: str = Query("txt")):
    fmt = format.lower()
    if fmt not in exports.EXPORT_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported export format: {format}")
    rec = await _get_recording(recording_id)
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    content = exports.build_export(rec.transcript, fmt, rec.speaker_names)
    stem = Path(rec.original_filename).stem or "transcript"
    return Response(
        content=content,
        media_type=exports.EXPORT_MEDIA_TYPES[fmt],
        headers={"Content-Disposition": f'attachment; filename="{stem}.{fmt}"'},
    )
