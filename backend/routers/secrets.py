from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from schemas import SecretSet, SecretStatus, SecretStatusList, SecretVerifyResult
from services import secrets as secrets_service

router = APIRouter(prefix="/secrets", tags=["secrets"])


def _check_key(key: str) -> None:
    if key not in secrets_service.SECRET_KEYS:
        raise HTTPException(status_code=404, detail=f"Unknown secret: {key}")


@router.get("", response_model=SecretStatusList)
async def list_secrets():
    return SecretStatusList(secrets=[SecretStatus(**item) for item in await secrets_service.list_secret_status()])


@router.put("/{key}", response_model=SecretStatus)
async def set_secret(key: str, payload: SecretSet):
    _check_key(key)
    value = payload.value.strip()
    if not value:
        raise HTTPException(status_code=400, detail="Token cannot be empty")
    await secrets_service.set_secret(key, value)
    for item in await secrets_service.list_secret_status():
        if item["key"] == key:
            return SecretStatus(**item)
    raise HTTPException(status_code=500, detail="Failed to save token")


@router.delete("/{key}", status_code=204)
async def clear_secret(key: str):
    _check_key(key)
    await secrets_service.delete_secret(key)
    return Response(status_code=204)


@router.post("/{key}/verify", response_model=SecretVerifyResult)
async def verify_secret(key: str):
    _check_key(key)
    result = await secrets_service.verify_secret(key)
    return SecretVerifyResult(**result)
