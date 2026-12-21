import asyncio
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse, Response

from config import media_kind, settings
from models import Recording
from schemas import (
    CustomSubtitleApplyOut,
    CustomSubtitleOut,
    CustomSubtitleRequest,
    IdentifySpeakersOut,
    SpeakerSuggestion,
)
from services import custom_subtitles, speaker_id, video
from services.app_settings import get_app_settings

router = APIRouter(prefix="/recordings", tags=["ai-tools"])


async def _get_recording(recording_id: UUID) -> Recording:
    rec = await Recording.get_or_none(id=recording_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    return rec


def custom_ass_path(recording_id: UUID) -> Path:
    return settings.upload_dir / f"{recording_id}.custom.ass"


def custom_video_path(recording_id: UUID) -> Path:
    return settings.upload_dir / f"{recording_id}.custom.mp4"


def _request_error(exc: Exception) -> HTTPException:
    message = str(exc) or exc.__class__.__name__
    if "not configured" in message:
        return HTTPException(status_code=400, detail=message)
    if "no speaker labels" in message or "is empty" in message:
        return HTTPException(status_code=400, detail=message)
    return HTTPException(status_code=502, detail=message)


@router.post("/{recording_id}/custom-subtitles", response_model=CustomSubtitleOut)
async def create_custom_subtitles(recording_id: UUID, payload: CustomSubtitleRequest):
    rec = await _get_recording(recording_id)
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    instructions = payload.instructions.strip()
    if not instructions:
        raise HTTPException(status_code=400, detail="Style instructions cannot be empty")

    app_settings = await get_app_settings()
    model = app_settings["openrouter_model"]
    try:
        content = await custom_subtitles.generate_custom_ass(
            rec.transcript, rec.speaker_names, instructions, model
        )
    except (RuntimeError, ValueError) as exc:
        raise _request_error(exc) from exc

    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    custom_ass_path(recording_id).write_text(content, encoding="utf-8", newline="")

    stem = Path(rec.original_filename).stem or "transcript"
    return CustomSubtitleOut(content=content, model=model, filename=f"{stem}.custom.ass")


@router.post("/{recording_id}/custom-subtitles/apply", response_model=CustomSubtitleApplyOut)
async def apply_custom_subtitles(recording_id: UUID):
    """Burn the last generated custom ASS into the video so it can be viewed in the player."""
    rec = await _get_recording(recording_id)
    if media_kind(rec.file_type) != "video":
        raise HTTPException(
            status_code=400,
            detail="Custom subtitles can only be applied to video recordings",
        )
    ass_path = custom_ass_path(recording_id)
    if not ass_path.exists():
        raise HTTPException(status_code=409, detail="Generate a custom subtitle first")
    if not video.ffmpeg_available():
        raise HTTPException(status_code=503, detail="FFmpeg is not available on the server")

    source = settings.upload_dir / rec.stored_filename
    if not source.exists():
        raise HTTPException(status_code=404, detail="Video file not found")

    destination = custom_video_path(recording_id)
    try:
        await asyncio.to_thread(
            video.inject_subtitles, source, ass_path, destination, "burn", "ass", source.suffix
        )
    except video.SubtitleError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return CustomSubtitleApplyOut(
        video_url=f"/api/recordings/{recording_id}/custom-video",
        file_size=destination.stat().st_size,
        created_at=datetime.now(timezone.utc),
    )


@router.get("/{recording_id}/custom-video")
async def get_custom_video(recording_id: UUID, download: bool = Query(False)):
    rec = await _get_recording(recording_id)
    path = custom_video_path(recording_id)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Custom subtitled video has not been generated")
    if download:
        filename = f"{Path(rec.original_filename).stem}.custom.mp4"
        return FileResponse(path, media_type="video/mp4", filename=filename)
    return FileResponse(path, media_type="video/mp4")


@router.delete("/{recording_id}/custom-video", status_code=204)
async def delete_custom_video(recording_id: UUID):
    rec = await _get_recording(recording_id)
    custom_video_path(rec.id).unlink(missing_ok=True)
    custom_ass_path(rec.id).unlink(missing_ok=True)
    return Response(status_code=204)


@router.post("/{recording_id}/identify-speakers", response_model=IdentifySpeakersOut)
async def identify_speakers(recording_id: UUID):
    rec = await _get_recording(recording_id)
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")

    app_settings = await get_app_settings()
    model = app_settings["openrouter_model"]
    try:
        suggestions = await speaker_id.identify_speakers(
            rec.transcript, rec.speaker_names, model
        )
    except (RuntimeError, ValueError) as exc:
        raise _request_error(exc) from exc

    return IdentifySpeakersOut(
        suggestions=[SpeakerSuggestion(**item) for item in suggestions], model=model
    )
