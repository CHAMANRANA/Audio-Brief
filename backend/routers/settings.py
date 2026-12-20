from fastapi import APIRouter

from schemas import SettingsOut, SettingsUpdate
from services import transcription
from services.app_settings import get_app_settings, update_app_settings

router = APIRouter(prefix="/settings", tags=["settings"])

MODEL_SETTING_KEYS = ("device", "whisper_model", "compute_type")


@router.get("", response_model=SettingsOut)
async def read_settings():
    return SettingsOut(**await get_app_settings())


@router.put("", response_model=SettingsOut)
async def write_settings(payload: SettingsUpdate):
    updates = payload.model_dump(exclude_none=True)
    before = await get_app_settings()
    after = await update_app_settings(updates)
    if any(before.get(key) != after.get(key) for key in MODEL_SETTING_KEYS):
        transcription.clear_model_cache()
    return SettingsOut(**after)
