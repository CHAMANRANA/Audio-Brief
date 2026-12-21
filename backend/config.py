import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _default_device() -> str:
    raw = (os.getenv("WHISPER_DEVICE") or "cuda").strip().lower()
    if raw.startswith("cuda"):
        return "cuda:0" if raw == "cuda" else raw
    return "cpu"


@dataclass
class Settings:
    openrouter_model: str = field(default_factory=lambda: os.getenv("OPENROUTER_MODEL", "openai/gpt-4o-mini"))
    openrouter_url: str = field(default_factory=lambda: os.getenv("OPENROUTER_URL", "https://openrouter.ai/api/v1/chat/completions"))

    whisper_model: str = field(default_factory=lambda: os.getenv("WHISPER_MODEL", "medium"))
    whisper_device: str = field(default_factory=_default_device)
    whisper_compute_type: str = field(default_factory=lambda: os.getenv("WHISPER_COMPUTE_TYPE", "float32"))
    whisper_batch_size: int = field(default_factory=lambda: int(os.getenv("WHISPER_BATCH_SIZE", "4")))
    whisper_language: str | None = field(default_factory=lambda: os.getenv("WHISPER_LANGUAGE") or None)

    data_dir: Path = field(default_factory=lambda: Path(os.getenv("DATA_DIR", "data")))
    cors_origins: list[str] = field(default_factory=lambda: ["*"])

    @property
    def data_path(self) -> Path:
        path = self.data_dir if self.data_dir.is_absolute() else BASE_DIR / self.data_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def upload_dir(self) -> Path:
        path = self.data_path / "uploads"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def db_path(self) -> Path:
        return self.data_path / "audiobrief.db"

    @property
    def db_url(self) -> str:
        return f"sqlite://{self.db_path.as_posix()}"

    @property
    def secret_key_path(self) -> Path:
        return self.data_path / "secret.key"


settings = Settings()

AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".opus", ".wma", ".aiff"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".mkv", ".m4v", ".avi"}
ALLOWED_EXTENSIONS = AUDIO_EXTENSIONS | VIDEO_EXTENSIONS


def media_kind(file_type: str | None) -> str:
    """Return "video" for video containers, "audio" for everything else."""
    ext = f".{(file_type or '').lstrip('.').lower()}"
    return "video" if ext in VIDEO_EXTENSIONS else "audio"

WHISPER_MODELS = ["tiny", "base", "small", "medium", "large-v3"]
COMPUTE_TYPES = ["float32", "float16", "int8"]

DEFAULT_APP_SETTINGS = {
    "openrouter_model": settings.openrouter_model,
    "language": settings.whisper_language or "auto",
    "default_mode": "transcribe",
    "chunk_chars": 12000,
    "device": settings.whisper_device,
    "whisper_model": settings.whisper_model,
    "compute_type": settings.whisper_compute_type,
    "batch_size": settings.whisper_batch_size,
}

ANALYSIS_PROMPT_VERSION = "v1"
