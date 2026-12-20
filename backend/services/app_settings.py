from typing import Any

from config import DEFAULT_APP_SETTINGS
from models import Setting


async def get_app_settings() -> dict[str, Any]:
    values = dict(DEFAULT_APP_SETTINGS)
    rows = await Setting.all()
    for row in rows:
        if row.key not in values:
            continue
        raw = row.value
        values[row.key] = raw.get("value") if isinstance(raw, dict) and "value" in raw else raw
    return values


async def update_app_settings(updates: dict[str, Any]) -> dict[str, Any]:
    for key, value in updates.items():
        if key not in DEFAULT_APP_SETTINGS or value is None:
            continue
        stored = {"value": value}
        row = await Setting.get_or_none(key=key)
        if row is None:
            await Setting.create(key=key, value=stored)
        else:
            row.value = stored
            await row.save()
    return await get_app_settings()
