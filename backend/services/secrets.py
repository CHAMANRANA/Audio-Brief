"""Encrypted secret storage (Hugging Face token, OpenRouter API key).

Secrets are encrypted with Fernet and stored in the SQLite `secrets` table.
The master key lives in backend/data/secret.key (generated on first use) or
in the AUDIOBRIEF_SECRET_KEY environment variable. Plaintext values are only
decrypted on demand and are never returned by the API.
"""

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from cryptography.fernet import Fernet, InvalidToken

from config import BASE_DIR, settings
from models import Secret

SECRET_KEYS = ("hf_token", "openrouter_api_key")

HF_WHOAMI_URL = "https://huggingface.co/api/whoami-v2"
HF_DIARIZATION_MODEL = "pyannote/speaker-diarization-community-1"
HF_MODEL_URL = f"https://huggingface.co/api/models/{HF_DIARIZATION_MODEL}"
OPENROUTER_KEY_URL = "https://openrouter.ai/api/v1/key"


def _fernet() -> Fernet:
    env_key = os.getenv("AUDIOBRIEF_SECRET_KEY", "").strip()
    if env_key:
        return Fernet(env_key.encode("utf-8"))

    key_path = settings.secret_key_path
    if not key_path.exists():
        key_path.write_bytes(Fernet.generate_key())
        try:
            os.chmod(key_path, 0o600)
        except OSError:
            pass
    return Fernet(key_path.read_bytes().strip())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt(token: str) -> str:
    return _fernet().decrypt(token.encode("utf-8")).decode("utf-8")


def mask_secret(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 8:
        return "••••"
    return f"{value[:3]}…{value[-4:]}"


async def set_secret(key: str, value: str) -> None:
    value = value.strip()
    if not value:
        raise ValueError("Secret value cannot be empty")
    ciphertext = encrypt(value)
    row = await Secret.get_or_none(key=key)
    if row is None:
        await Secret.create(key=key, ciphertext=ciphertext)
    else:
        row.ciphertext = ciphertext
        await row.save()


async def get_secret(key: str) -> str | None:
    row = await Secret.get_or_none(key=key)
    if row is None:
        return None
    try:
        return decrypt(row.ciphertext)
    except InvalidToken:
        return None


async def delete_secret(key: str) -> bool:
    row = await Secret.get_or_none(key=key)
    if row is None:
        return False
    await row.delete()
    return True


async def list_secret_status() -> list[dict[str, Any]]:
    rows = {row.key: row for row in await Secret.all()}
    result: list[dict[str, Any]] = []
    for key in SECRET_KEYS:
        row = rows.get(key)
        masked = None
        if row is not None:
            try:
                masked = mask_secret(decrypt(row.ciphertext))
            except InvalidToken:
                masked = None
        result.append(
            {
                "key": key,
                "configured": row is not None,
                "masked": masked,
                "updated_at": row.updated_at if row is not None else None,
            }
        )
    return result


def _remove_env_lines(keys: set[str]) -> None:
    env_path = BASE_DIR / ".env"
    if not env_path.exists():
        return
    lines = env_path.read_text(encoding="utf-8").splitlines()
    kept = [line for line in lines if line.split("=", 1)[0].strip() not in keys]
    if len(kept) != len(lines):
        env_path.write_text("\n".join(kept) + "\n", encoding="utf-8")


async def migrate_legacy_secrets() -> None:
    """Move secrets out of hf_token.txt and .env into encrypted storage once."""
    migrated: set[str] = set()

    token_file = BASE_DIR / "hf_token.txt"
    if token_file.exists():
        value = token_file.read_text(encoding="utf-8").strip()
        if value and await Secret.get_or_none(key="hf_token") is None:
            await set_secret("hf_token", value)
            migrated.add("hf_token")
        token_file.unlink(missing_ok=True)

    env_path = BASE_DIR / ".env"
    env_values: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                name, value = line.split("=", 1)
                env_values[name.strip()] = value.strip()

    env_to_secret = {"HF_TOKEN": "hf_token", "OPENROUTER_API_KEY": "openrouter_api_key"}
    removed_env: set[str] = set()
    for env_name, secret_key in env_to_secret.items():
        value = env_values.get(env_name, "")
        if not value:
            continue
        if await Secret.get_or_none(key=secret_key) is None:
            await set_secret(secret_key, value)
            migrated.add(secret_key)
        removed_env.add(env_name)

    if removed_env:
        _remove_env_lines(removed_env)


async def verify_hf_token(token: str) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=20) as client:
        whoami = await client.get(HF_WHOAMI_URL, headers=headers)
        if whoami.status_code == 401:
            return {"valid": False, "detail": "Token is invalid or expired", "username": None, "can_access_diarization": False}
        if whoami.status_code >= 400:
            return {"valid": False, "detail": f"Hugging Face returned {whoami.status_code}", "username": None, "can_access_diarization": False}
        data = whoami.json()
        username = data.get("name") or data.get("fullname")

        model = await client.get(HF_MODEL_URL, headers=headers)
        can_access = model.status_code == 200
        detail = f"Valid — signed in as {username}" if username else "Valid token"
        if not can_access:
            detail += f"; no access to {HF_DIARIZATION_MODEL} (accept its license on Hugging Face)"
        return {
            "valid": True,
            "detail": detail,
            "username": username,
            "can_access_diarization": can_access,
        }


async def verify_openrouter_key(key: str) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {key}"}
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(OPENROUTER_KEY_URL, headers=headers)
        if response.status_code == 401:
            return {"valid": False, "detail": "Key is invalid or revoked", "username": None}
        if response.status_code >= 400:
            return {"valid": False, "detail": f"OpenRouter returned {response.status_code}", "username": None}
        data = response.json().get("data") or {}
        label = data.get("label") or "API key"
        limit = data.get("limit")
        usage = data.get("usage")
        detail = f"Valid — {label}"
        if limit is not None and usage is not None:
            detail += f" (used ${float(usage):.4f} of ${float(limit):.2f})"
        return {"valid": True, "detail": detail, "username": label}


async def verify_secret(key: str) -> dict[str, Any]:
    value = await get_secret(key)
    if not value:
        return {"valid": False, "detail": "No token is saved", "username": None}
    try:
        if key == "hf_token":
            return await verify_hf_token(value)
        if key == "openrouter_api_key":
            return await verify_openrouter_key(value)
    except httpx.HTTPError as exc:
        return {"valid": False, "detail": f"Could not reach the service: {exc}", "username": None}
    return {"valid": False, "detail": f"Unknown secret: {key}", "username": None}
