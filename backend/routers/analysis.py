from uuid import UUID

from fastapi import APIRouter, HTTPException

from models import Analysis, Recording
from schemas import AnalysisOut, AnalysisResult
from services.analysis import transcript_hash
from services.app_settings import get_app_settings
from services.jobs import job_manager
from services.talktime import compute_talk_time

router = APIRouter(prefix="/recordings", tags=["analysis"])


async def _get_recording(recording_id: UUID) -> Recording:
    rec = await Recording.get_or_none(id=recording_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Recording not found")
    return rec


def _completed(existing: Analysis, talk: list[dict]) -> AnalysisOut:
    return AnalysisOut(
        status="completed",
        result=AnalysisResult.model_validate(existing.result),
        talk_time=talk,
        model=existing.model,
        created_at=existing.created_at,
    )


@router.get("/{recording_id}/analysis", response_model=AnalysisOut)
async def get_analysis(recording_id: UUID):
    rec = await _get_recording(recording_id)
    talk = compute_talk_time(rec.transcript)
    if not rec.transcript:
        return AnalysisOut(status="none", talk_time=talk)

    app_settings = await get_app_settings()
    model = app_settings["openrouter_model"]
    hash_ = transcript_hash(rec.transcript, model)
    existing = await Analysis.get_or_none(
        recording_id=recording_id, kind="overview", transcript_hash=hash_
    )
    if existing is not None:
        return _completed(existing, talk)
    if str(recording_id) in job_manager.analysis_pending:
        return AnalysisOut(status="pending", talk_time=talk, model=model)
    if str(recording_id) in job_manager.analysis_errors:
        return AnalysisOut(
            status="failed",
            talk_time=talk,
            model=model,
            error_message=job_manager.analysis_errors[str(recording_id)],
        )
    return AnalysisOut(status="none", talk_time=talk, model=model)


@router.post("/{recording_id}/analysis", response_model=AnalysisOut, status_code=202)
async def generate_analysis(recording_id: UUID):
    rec = await _get_recording(recording_id)
    if not rec.transcript:
        raise HTTPException(status_code=409, detail="Transcript is not ready")
    talk = compute_talk_time(rec.transcript)

    app_settings = await get_app_settings()
    model = app_settings["openrouter_model"]
    hash_ = transcript_hash(rec.transcript, model)
    existing = await Analysis.get_or_none(
        recording_id=recording_id, kind="overview", transcript_hash=hash_
    )
    if existing is not None:
        return _completed(existing, talk)
    if str(recording_id) not in job_manager.analysis_pending:
        job_manager.enqueue_analysis(str(recording_id), model, hash_)
    return AnalysisOut(status="pending", talk_time=talk, model=model)
