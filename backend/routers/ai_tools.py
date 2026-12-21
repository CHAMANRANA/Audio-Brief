from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, HTTPException

from models import Recording
from schemas import (
    CustomSubtitleOut,
    CustomSubtitleRequest,
    IdentifySpeakersOut,
    SpeakerSuggestion,
)
from services import custom_subtitles, speaker_id
from services.app_settings import get_app_settings

router = APIRouter(prefix="/recordings", tags=["ai-tools"])


async def _get_recording(recording_id: UUID) -> Recording:
    rec = await Recording.get_or_none(id=recording_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    return rec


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

    stem = Path(rec.original_filename).stem or "transcript"
    return CustomSubtitleOut(content=content, model=model, filename=f"{stem}.custom.ass")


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
