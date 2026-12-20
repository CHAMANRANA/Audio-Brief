import pytest

from services import secrets as secrets_service


class FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None):
        self.status_code = status_code
        self._payload = payload or {}

    def json(self):
        return self._payload


class FakeAsyncClient:
    def __init__(self, responses: dict[str, FakeResponse]):
        self.responses = responses

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, url, headers=None):
        for key, response in self.responses.items():
            if key in url:
                return response
        return FakeResponse(404)


def test_encrypt_decrypt_roundtrip():
    token = "hf_secret_value_123456"
    ciphertext = secrets_service.encrypt(token)
    assert ciphertext != token
    assert token not in ciphertext
    assert secrets_service.decrypt(ciphertext) == token


def test_mask_secret():
    assert secrets_service.mask_secret("hf_abcdefgh1234") == "hf_…1234"
    assert secrets_service.mask_secret("short") == "••••"
    assert secrets_service.mask_secret("") is None
    assert secrets_service.mask_secret(None) is None


def test_secrets_api_never_returns_plaintext(client):
    token = "hf_super_secret_token_value_9876"
    response = client.put("/api/secrets/hf_token", json={"value": token})
    assert response.status_code == 200
    body = response.json()
    assert body["configured"] is True
    assert body["masked"] == "hf_…9876"
    assert token not in response.text

    listing = client.get("/api/secrets")
    assert listing.status_code == 200
    assert token not in listing.text
    by_key = {item["key"]: item for item in listing.json()["secrets"]}
    assert set(by_key) == {"hf_token", "openrouter_api_key"}
    assert by_key["hf_token"]["configured"] is True
    assert by_key["hf_token"]["masked"] == "hf_…9876"
    assert by_key["openrouter_api_key"]["configured"] is True


def test_secrets_api_set_clear_and_unknown_key(client):
    assert client.put("/api/secrets/hf_token", json={"value": "   "}).status_code == 400
    assert client.put("/api/secrets/not_a_key", json={"value": "x"}).status_code == 404
    assert client.delete("/api/secrets/not_a_key").status_code == 404

    cleared = client.delete("/api/secrets/hf_token")
    assert cleared.status_code == 204
    listing = client.get("/api/secrets").json()["secrets"]
    hf = next(item for item in listing if item["key"] == "hf_token")
    assert hf["configured"] is False
    assert hf["masked"] is None


def test_verify_hf_token_valid_and_model_access(client, monkeypatch):
    client.put("/api/secrets/hf_token", json={"value": "hf_valid_token_123456"})
    fake = FakeAsyncClient(
        {
            "whoami-v2": FakeResponse(200, {"name": "chaman"}),
            "api/models/pyannote": FakeResponse(200, {"id": "pyannote/speaker-diarization-community-1"}),
        }
    )
    monkeypatch.setattr(secrets_service.httpx, "AsyncClient", lambda **kwargs: fake)
    result = client.post("/api/secrets/hf_token/verify").json()
    assert result["valid"] is True
    assert result["username"] == "chaman"
    assert result["can_access_diarization"] is True
    assert "chaman" in result["detail"]


def test_verify_hf_token_without_model_access(client, monkeypatch):
    client.put("/api/secrets/hf_token", json={"value": "hf_valid_token_123456"})
    fake = FakeAsyncClient(
        {
            "whoami-v2": FakeResponse(200, {"name": "chaman"}),
            "api/models/pyannote": FakeResponse(403, {}),
        }
    )
    monkeypatch.setattr(secrets_service.httpx, "AsyncClient", lambda **kwargs: fake)
    result = client.post("/api/secrets/hf_token/verify").json()
    assert result["valid"] is True
    assert result["can_access_diarization"] is False
    assert "pyannote/speaker-diarization-community-1" in result["detail"]


def test_verify_hf_token_invalid(client, monkeypatch):
    client.put("/api/secrets/hf_token", json={"value": "hf_bad_token_123456"})
    fake = FakeAsyncClient({"whoami-v2": FakeResponse(401, {})})
    monkeypatch.setattr(secrets_service.httpx, "AsyncClient", lambda **kwargs: fake)
    result = client.post("/api/secrets/hf_token/verify").json()
    assert result["valid"] is False
    assert "invalid" in result["detail"].lower()


def test_verify_openrouter_key(client, monkeypatch):
    client.put("/api/secrets/openrouter_api_key", json={"value": "sk-or-valid-key-123456"})
    fake = FakeAsyncClient(
        {
            "api/v1/key": FakeResponse(
                200,
                {"data": {"label": "my-key", "limit": 10, "usage": 0.25}},
            )
        }
    )
    monkeypatch.setattr(secrets_service.httpx, "AsyncClient", lambda **kwargs: fake)
    result = client.post("/api/secrets/openrouter_api_key/verify").json()
    assert result["valid"] is True
    assert result["username"] == "my-key"
    assert "$0.2500" in result["detail"]


def test_verify_without_saved_token(client):
    client.delete("/api/secrets/hf_token")
    result = client.post("/api/secrets/hf_token/verify").json()
    assert result["valid"] is False
    assert "No token" in result["detail"]


def test_verify_network_error(client, monkeypatch):
    client.put("/api/secrets/hf_token", json={"value": "hf_token_123456"})

    class BrokenClient:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            raise secrets_service.httpx.ConnectError("offline")

        async def __aexit__(self, *args):
            return False

    monkeypatch.setattr(secrets_service.httpx, "AsyncClient", BrokenClient)
    result = client.post("/api/secrets/hf_token/verify").json()
    assert result["valid"] is False
    assert "Could not reach" in result["detail"]


def test_migrate_legacy_secrets(client, tmp_path, monkeypatch):
    from models import Secret

    client.delete("/api/secrets/hf_token")
    client.delete("/api/secrets/openrouter_api_key")

    monkeypatch.setattr(secrets_service, "BASE_DIR", tmp_path)
    (tmp_path / "hf_token.txt").write_text("hf_legacy_file_token_1234\n", encoding="utf-8")
    (tmp_path / ".env").write_text(
        "HF_TOKEN=hf_legacy_env_token_5678\n"
        "OPENROUTER_API_KEY=sk-or-legacy-env-key-9012\n"
        "WHISPER_MODEL=medium\n"
        "DATA_DIR=data\n",
        encoding="utf-8",
    )

    client.portal.call(secrets_service.migrate_legacy_secrets)

    assert not (tmp_path / "hf_token.txt").exists()
    env_text = (tmp_path / ".env").read_text(encoding="utf-8")
    assert "HF_TOKEN" not in env_text
    assert "OPENROUTER_API_KEY" not in env_text
    assert "WHISPER_MODEL=medium" in env_text
    assert "DATA_DIR=data" in env_text

    assert client.portal.call(secrets_service.get_secret, "hf_token") == "hf_legacy_file_token_1234"
    assert (
        client.portal.call(secrets_service.get_secret, "openrouter_api_key")
        == "sk-or-legacy-env-key-9012"
    )

    async def _ciphertext():
        return (await Secret.get(key="hf_token")).ciphertext

    stored = client.portal.call(_ciphertext)
    assert "hf_legacy_file_token_1234" not in stored


def test_migrate_does_not_overwrite_existing_secret(client, tmp_path, monkeypatch):
    monkeypatch.setattr(secrets_service, "BASE_DIR", tmp_path)
    client.put("/api/secrets/hf_token", json={"value": "hf_already_stored_9999"})
    (tmp_path / "hf_token.txt").write_text("hf_old_file_token_0000\n", encoding="utf-8")

    client.portal.call(secrets_service.migrate_legacy_secrets)

    assert client.portal.call(secrets_service.get_secret, "hf_token") == "hf_already_stored_9999"
    assert not (tmp_path / "hf_token.txt").exists()
