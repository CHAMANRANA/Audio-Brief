import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from db import close_db, init_db
from routers import (
    ai_tools,
    analysis,
    models as models_router,
    recordings,
    secrets as secrets_router,
    settings as settings_router,
    system as system_router,
)
from services.jobs import job_manager
from services.secrets import migrate_legacy_secrets


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    if os.getenv("AUDIOBRIEF_SKIP_MIGRATION") != "1":
        await migrate_legacy_secrets()
    await job_manager.start()
    print("AudioBrief backend ready", flush=True)
    yield
    await job_manager.stop()
    await close_db()


app = FastAPI(title="AudioBrief API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

app.include_router(recordings.router, prefix="/api")
app.include_router(analysis.router, prefix="/api")
app.include_router(ai_tools.router, prefix="/api")
app.include_router(settings_router.router, prefix="/api")
app.include_router(models_router.router, prefix="/api")
app.include_router(secrets_router.router, prefix="/api")
app.include_router(system_router.router, prefix="/api")


@app.get("/api/health")
async def health():
    return {"status": "ok"}
