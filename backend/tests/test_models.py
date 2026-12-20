from routers import models as models_router

SAMPLE_PAYLOAD = {
    "data": [
        {
            "id": "openai/gpt-4o-mini",
            "name": "OpenAI: GPT-4o mini",
            "context_length": 128000,
            "pricing": {"prompt": "0.00000015", "completion": "0.0000006"},
        },
        {
            "id": "anthropic/claude-3.5-haiku",
            "name": "Anthropic: Claude 3.5 Haiku",
            "context_length": 200000,
            "pricing": {"prompt": "0.0000008", "completion": "0.000004"},
        },
        {"id": "no-name/model"},
    ]
}


def test_list_models_parses_and_caches(client, monkeypatch):
    models_router._cache["models"] = None
    models_router._cache["fetched_at"] = 0.0
    calls = []

    async def fake_fetch():
        calls.append(1)
        return SAMPLE_PAYLOAD

    monkeypatch.setattr(models_router, "_fetch_models", fake_fetch)

    first = client.get("/api/models")
    assert first.status_code == 200
    models = first.json()["models"]
    assert [m["id"] for m in models] == [
        "anthropic/claude-3.5-haiku",
        "no-name/model",
        "openai/gpt-4o-mini",
    ]
    gpt = next(m for m in models if m["id"] == "openai/gpt-4o-mini")
    assert gpt["name"] == "OpenAI: GPT-4o mini"
    assert gpt["context_length"] == 128000
    assert gpt["prompt_price"] == "0.00000015"
    assert gpt["completion_price"] == "0.0000006"
    fallback = next(m for m in models if m["id"] == "no-name/model")
    assert fallback["name"] == "no-name/model"

    second = client.get("/api/models")
    assert second.status_code == 200
    assert len(calls) == 1  # served from cache

    refreshed = client.get("/api/models", params={"refresh": "true"})
    assert refreshed.status_code == 200
    assert len(calls) == 2


def test_list_models_upstream_failure_returns_502(client, monkeypatch):
    models_router._cache["models"] = None
    models_router._cache["fetched_at"] = 0.0

    async def failing_fetch():
        raise RuntimeError("network down")

    monkeypatch.setattr(models_router, "_fetch_models", failing_fetch)
    response = client.get("/api/models")
    assert response.status_code == 502
    assert "Could not load OpenRouter models" in response.json()["detail"]
