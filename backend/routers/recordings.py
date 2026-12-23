import asyncio
import mimetypes
import shutil
import subprocess
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response

from config import ALLOWED_EXTENSIONS, media_kind, settings
from models import Analysis, CustomSubtitle, Recording, SubtitleExport
from schemas import (
    RecordingDetail,
    RecordingList,
    RecordingSummary,
    SpeakerNamesUpdate,
    SubtitleExportOut,
    SubtitleRequest,
    Transcript,
)
from services import exports, video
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
        media_kind=media_kind(rec.file_type),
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
    await SubtitleExport.filter(recording_id=recording_id).delete()
    for entry in await CustomSubtitle.filter(recording_id=recording_id):
        (settings.upload_dir / f"{recording_id}.custom-{entry.id}.mp4").unlink(missing_ok=True)
        if entry.video_filename:
            (settings.upload_dir / entry.video_filename).unlink(missing_ok=True)
    await CustomSubtitle.filter(recording_id=recording_id).delete()
    await rec.delete()
    (settings.upload_dir / stored).unlink(missing_ok=True)
    _subtitled_path(recording_id).unlink(missing_ok=True)
    _canvas_path(recording_id).unlink(missing_ok=True)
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


@router.get("/{recording_id}/subtitles.vtt")
async def player_subtitles(
    recording_id: UUID,
    offset_ms: int = Query(exports.CAPTION_OFFSET_MS, ge=-5000, le=5000),
    speakers: bool = Query(True),
):
    """WebVTT track for the in-browser video player."""
    rec = await _get_recording(recording_id)
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    content = exports.build_player_vtt(
        rec.transcript, rec.speaker_names, offset_ms=offset_ms, speakers=speakers
    )
    return Response(
        content=content,
        media_type="text/vtt; charset=utf-8",
        headers={"Cache-Control": "no-cache"},
    )


def _subtitled_path(recording_id: UUID) -> Path:
    return settings.upload_dir / f"{recording_id}.subtitled.mp4"


@router.post("/{recording_id}/subtitles", response_model=SubtitleExportOut, status_code=201)
async def create_subtitles(recording_id: UUID, payload: SubtitleRequest):
    rec = await _get_recording(recording_id)
    if media_kind(rec.file_type) != "video":
        raise HTTPException(status_code=400, detail="Subtitle injection needs a video file")
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    if not video.ffmpeg_available():
        raise HTTPException(status_code=503, detail="FFmpeg is not available on the server")

    source = settings.upload_dir / rec.stored_filename
    if not source.exists():
        raise HTTPException(status_code=404, detail="Media file not found")

    subtitle_text = exports.build_export(rec.transcript, payload.format, rec.speaker_names)
    subtitle_path = settings.upload_dir / f"{recording_id}.subs.{payload.format}"
    subtitle_path.write_text(subtitle_text, encoding="utf-8", newline="")
    destination = _subtitled_path(recording_id)
    try:
        await asyncio.to_thread(
            video.inject_subtitles,
            source,
            subtitle_path,
            destination,
            payload.mode,
            payload.format,
            Path(rec.stored_filename).suffix,
        )
    except video.SubtitleError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        subtitle_path.unlink(missing_ok=True)

    await SubtitleExport.filter(recording_id=recording_id).delete()
    export = await SubtitleExport.create(
        recording_id=recording_id,
        mode=payload.mode,
        subtitle_format=payload.format,
        stored_filename=destination.name,
        file_size=destination.stat().st_size,
    )
    return SubtitleExportOut(
        mode=export.mode,
        format=export.subtitle_format,
        file_size=export.file_size,
        created_at=export.created_at,
        download_url=f"/api/recordings/{recording_id}/subtitled?download=true",
    )


@router.get("/{recording_id}/subtitled")
async def get_subtitled(recording_id: UUID, download: bool = Query(False)):
    rec = await _get_recording(recording_id)
    path = _subtitled_path(recording_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Subtitled video has not been generated")
    filename = f"{Path(rec.original_filename).stem}.subtitled.mp4"
    if download:
        return FileResponse(path, media_type="video/mp4", filename=filename)
    return FileResponse(path, media_type="video/mp4")


@router.delete("/{recording_id}/subtitles", status_code=204)
async def delete_subtitles(recording_id: UUID):
    rec = await _get_recording(recording_id)
    await SubtitleExport.filter(recording_id=recording_id).delete()
    _subtitled_path(rec.id).unlink(missing_ok=True)
    return Response(status_code=204)


def _canvas_path(recording_id: UUID) -> Path:
    return settings.upload_dir / f"{recording_id}.canvas.mp4"


@router.post("/{recording_id}/canvas-video", response_model=SubtitleExportOut, status_code=201)
async def create_canvas_video(recording_id: UUID):
    """Pack an audio recording into an MP4 with a black canvas and soft subtitles."""
    rec = await _get_recording(recording_id)
    if media_kind(rec.file_type) == "video":
        raise HTTPException(status_code=400, detail="This recording is already a video")
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    if not video.ffmpeg_available():
        raise HTTPException(status_code=503, detail="FFmpeg is not available on the server")

    source = settings.upload_dir / rec.stored_filename
    if not source.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")

    subtitle_text = exports.build_export(rec.transcript, "srt", rec.speaker_names)
    subtitle_path = settings.upload_dir / f"{recording_id}.canvas.srt"
    subtitle_path.write_text(subtitle_text, encoding="utf-8", newline="")
    destination = _canvas_path(recording_id)
    try:
        await asyncio.to_thread(
            video.pack_audio_as_video, source, subtitle_path, destination, "srt"
        )
    except video.SubtitleError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        subtitle_path.unlink(missing_ok=True)

    await SubtitleExport.filter(recording_id=recording_id, mode="canvas").delete()
    export = await SubtitleExport.create(
        recording_id=recording_id,
        mode="canvas",
        subtitle_format="srt",
        stored_filename=destination.name,
        file_size=destination.stat().st_size,
    )
    return SubtitleExportOut(
        mode=export.mode,
        format=export.subtitle_format,
        file_size=export.file_size,
        created_at=export.created_at,
        download_url=f"/api/recordings/{recording_id}/canvas-video?download=true",
    )


@router.get("/{recording_id}/canvas-video")
async def get_canvas_video(recording_id: UUID, download: bool = Query(False)):
    rec = await _get_recording(recording_id)
    path = _canvas_path(recording_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Video view has not been generated")
    if download:
        filename = f"{Path(rec.original_filename).stem}.mp4"
        return FileResponse(path, media_type="video/mp4", filename=filename)
    return FileResponse(path, media_type="video/mp4")


@router.delete("/{recording_id}/canvas-video", status_code=204)
async def delete_canvas_video(recording_id: UUID):
    rec = await _get_recording(recording_id)
    await SubtitleExport.filter(recording_id=recording_id, mode="canvas").delete()
    _canvas_path(rec.id).unlink(missing_ok=True)
    return Response(status_code=204)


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
