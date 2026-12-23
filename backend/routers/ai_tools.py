import asyncio
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse, Response

from config import media_kind, settings
from models import CustomSubtitle, Recording
from schemas import (
    CustomSubtitleApplyOut,
    CustomSubtitleList,
    CustomSubtitleOut,
    CustomSubtitleRename,
    CustomSubtitleRequest,
    CustomSubtitleSummary,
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


def custom_video_path(recording_id: UUID, subtitle_id: UUID) -> Path:
    return settings.upload_dir / f"{recording_id}.custom-{subtitle_id}.mp4"


def _ass_filename(rec: Recording) -> str:
    stem = Path(rec.original_filename).stem or "transcript"
    return f"{stem}.custom.ass"


def _style_names(content: str) -> list[str]:
    names: list[str] = []
    for line in content.splitlines():
        if line.startswith("Style:"):
            name = line[len("Style:") :].split(",")[0].strip()
            if name and name not in names:
                names.append(name)
    return names


def _summary(rec: Recording, entry: CustomSubtitle) -> CustomSubtitleSummary:
    has_video = bool(entry.video_filename) and (
        settings.upload_dir / entry.video_filename
    ).exists()
    return CustomSubtitleSummary(
        id=entry.id,
        name=entry.name,
        instructions=entry.instructions,
        model=entry.model,
        styles=entry.styles or [],
        has_video=has_video,
        video_url=(
            f"/api/recordings/{rec.id}/custom-subtitles/{entry.id}/video" if has_video else None
        ),
        created_at=entry.created_at,
    )


async def _get_entry(recording_id: UUID, subtitle_id: UUID) -> CustomSubtitle:
    entry = await CustomSubtitle.get_or_none(id=subtitle_id, recording_id=recording_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Custom subtitle not found")
    return entry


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

    entry = await CustomSubtitle.create(
        recording_id=recording_id,
        instructions=instructions,
        model=model,
        ass_content=content,
        styles=_style_names(content),
    )
    summary = _summary(rec, entry)
    return CustomSubtitleOut(
        **summary.model_dump(),
        content=content,
        filename=_ass_filename(rec),
    )


@router.get("/{recording_id}/custom-subtitles", response_model=CustomSubtitleList)
async def list_custom_subtitles(recording_id: UUID):
    rec = await _get_recording(recording_id)
    entries = await CustomSubtitle.filter(recording_id=recording_id).order_by("created_at")
    return CustomSubtitleList(items=[_summary(rec, entry) for entry in entries])


@router.post(
    "/{recording_id}/custom-subtitles/{subtitle_id}/apply",
    response_model=CustomSubtitleApplyOut,
)
async def apply_custom_subtitles(recording_id: UUID, subtitle_id: UUID):
    """Burn a generated custom ASS into the video (or a black canvas for audio)."""
    rec = await _get_recording(recording_id)
    entry = await _get_entry(recording_id, subtitle_id)
    if not video.ffmpeg_available():
        raise HTTPException(status_code=503, detail="FFmpeg is not available on the server")

    source = settings.upload_dir / rec.stored_filename
    if not source.exists():
        raise HTTPException(status_code=404, detail="Media file not found")

    destination = custom_video_path(recording_id, subtitle_id)
    ass_path = settings.upload_dir / f"{recording_id}.{subtitle_id}.ass"
    ass_path.write_text(entry.ass_content, encoding="utf-8", newline="")
    try:
        if media_kind(rec.file_type) == "video":
            await asyncio.to_thread(
                video.inject_subtitles, source, ass_path, destination, "burn", "ass", source.suffix
            )
        else:
            await asyncio.to_thread(video.burn_audio_as_video, source, ass_path, destination)
    except video.SubtitleError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        ass_path.unlink(missing_ok=True)

    old = entry.video_filename
    entry.video_filename = destination.name
    entry.video_size = destination.stat().st_size
    await entry.save()
    if old and old != destination.name:
        (settings.upload_dir / old).unlink(missing_ok=True)

    return CustomSubtitleApplyOut(
        video_url=f"/api/recordings/{recording_id}/custom-subtitles/{subtitle_id}/video",
        file_size=entry.video_size,
        created_at=datetime.now(timezone.utc),
    )


@router.get("/{recording_id}/custom-subtitles/{subtitle_id}/video")
async def get_custom_video(recording_id: UUID, subtitle_id: UUID, download: bool = Query(False)):
    rec = await _get_recording(recording_id)
    entry = await _get_entry(recording_id, subtitle_id)
    path = custom_video_path(recording_id, subtitle_id)
    if not entry.video_filename or not path.exists():
        raise HTTPException(status_code=404, detail="Custom subtitled video has not been generated")
    if download:
        filename = f"{Path(rec.original_filename).stem}.custom.mp4"
        return FileResponse(path, media_type="video/mp4", filename=filename)
    return FileResponse(path, media_type="video/mp4")


@router.get("/{recording_id}/custom-subtitles/{subtitle_id}/ass")
async def download_custom_ass(recording_id: UUID, subtitle_id: UUID):
    rec = await _get_recording(recording_id)
    entry = await _get_entry(recording_id, subtitle_id)
    return Response(
        content=entry.ass_content,
        media_type="text/x-ssa; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{_ass_filename(rec)}"'},
    )


@router.patch("/{recording_id}/custom-subtitles/{subtitle_id}", response_model=CustomSubtitleSummary)
async def rename_custom_subtitle(
    recording_id: UUID, subtitle_id: UUID, payload: CustomSubtitleRename
):
    rec = await _get_recording(recording_id)
    entry = await _get_entry(recording_id, subtitle_id)
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Subtitle name cannot be empty")
    entry.name = name
    await entry.save()
    return _summary(rec, entry)


@router.delete("/{recording_id}/custom-subtitles/{subtitle_id}", status_code=204)
async def delete_custom_subtitle(recording_id: UUID, subtitle_id: UUID):
    await _get_recording(recording_id)
    entry = await _get_entry(recording_id, subtitle_id)
    path = custom_video_path(recording_id, subtitle_id)
    await entry.delete()
    path.unlink(missing_ok=True)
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
