import time

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/models", tags=["models"])

OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
CACHE_TTL_SECONDS = 3600

_cache: dict[str, object] = {"fetched_at": 0.0, "models": None}


class ModelInfo(BaseModel):
    id: str
    name: str
    context_length: int | None = None
    prompt_price: str | None = None
    completion_price: str | None = None


class ModelList(BaseModel):
    models: list[ModelInfo]


def _parse_models(payload: dict) -> list[ModelInfo]:
    models: list[ModelInfo] = []
    for item in payload.get("data") or []:
        model_id = item.get("id")
        if not model_id:
            continue
        pricing = item.get("pricing") or {}
        models.append(
            ModelInfo(
                id=str(model_id),
                name=str(item.get("name") or model_id),
                context_length=item.get("context_length"),
                prompt_price=pricing.get("prompt"),
                completion_price=pricing.get("completion"),
            )
        )
    models.sort(key=lambda m: m.id.lower())
    return models


async def _fetch_models() -> dict:
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(OPENROUTER_MODELS_URL)
        response.raise_for_status()
        return response.json()


@router.get("", response_model=ModelList)
async def list_models(refresh: bool = False):
    now = time.time()
    cached = _cache.get("models")
    if (
        not refresh
        and cached is not None
        and now - float(_cache.get("fetched_at", 0.0)) < CACHE_TTL_SECONDS
    ):
        return ModelList(models=cached)  # type: ignore[arg-type]

    try:
        payload = await _fetch_models()
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not load OpenRouter models: {exc}",
        ) from exc

    models = _parse_models(payload)
    _cache["models"] = models
    _cache["fetched_at"] = now
    return ModelList(models=models)
