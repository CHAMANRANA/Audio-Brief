from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class Word(BaseModel):
    word: str
    start: float
    end: float
    score: float | None = None
    speaker: str | None = None


class Segment(BaseModel):
    start: float
    end: float
    speaker: str | None = None
    text: str
    words: list[Word] = Field(default_factory=list)


class Transcript(BaseModel):
    language: str | None = None
    segments: list[Segment] = Field(default_factory=list)
    diarize: bool = False


class RecordingSummary(BaseModel):
    id: UUID
    original_filename: str
    file_type: str
    media_kind: str = "audio"
    file_size: int
    duration_seconds: float | None = None
    language: str | None = None
    diarize: bool
    status: str
    stage: str
    error_message: str | None = None
    speaker_names: dict[str, str] | None = None
    has_analysis: bool = False
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None


class RecordingDetail(RecordingSummary):
    transcript: Transcript | None = None


class RecordingList(BaseModel):
    items: list[RecordingSummary]
    total: int
    limit: int
    offset: int


class SpeakerNamesUpdate(BaseModel):
    speaker_names: dict[str, str]


class SubtitleRequest(BaseModel):
    mode: Literal["soft", "burn"] = "soft"
    format: Literal["srt", "vtt"] = "srt"


class SubtitleExportOut(BaseModel):
    mode: str
    format: str
    file_size: int
    created_at: datetime
    download_url: str


class TalkTimeItem(BaseModel):
    speaker: str
    seconds: float
    percent: float


class ActionItem(BaseModel):
    task: str
    owner: str | None = None
    due: str | None = None
    timestamp: float | None = None


class SpeakerAnalysis(BaseModel):
    speaker: str
    summary: str
    key_points: list[str] = Field(default_factory=list)
    action_items: list[str] = Field(default_factory=list)


class AnalysisResult(BaseModel):
    short_summary: str
    detailed_summary: str
    key_points: list[str] = Field(default_factory=list)
    topics: list[str] = Field(default_factory=list)
    decisions: list[str] = Field(default_factory=list)
    action_items: list[ActionItem] = Field(default_factory=list)
    speaker_analysis: list[SpeakerAnalysis] = Field(default_factory=list)


class AnalysisOut(BaseModel):
    status: Literal["none", "pending", "completed", "failed"]
    result: AnalysisResult | None = None
    talk_time: list[TalkTimeItem] = Field(default_factory=list)
    model: str | None = None
    created_at: datetime | None = None
    error_message: str | None = None


class SettingsOut(BaseModel):
    openrouter_model: str
    language: str
    default_mode: Literal["transcribe", "diarize"]
    chunk_chars: int
    device: str
    whisper_model: str
    compute_type: str
    batch_size: int


class SettingsUpdate(BaseModel):
    openrouter_model: str | None = None
    language: str | None = None
    default_mode: Literal["transcribe", "diarize"] | None = None
    chunk_chars: int | None = Field(default=None, ge=2000, le=60000)
    device: str | None = None
    whisper_model: Literal["tiny", "base", "small", "medium", "large-v3"] | None = None
    compute_type: Literal["float32", "float16", "int8"] | None = None
    batch_size: int | None = Field(default=None, ge=1, le=16)


class SecretStatus(BaseModel):
    key: str
    configured: bool
    masked: str | None = None
    updated_at: datetime | None = None


class SecretStatusList(BaseModel):
    secrets: list[SecretStatus]


class SecretSet(BaseModel):
    value: str


class SecretVerifyResult(BaseModel):
    valid: bool
    detail: str
    username: str | None = None
    can_access_diarization: bool | None = None


class DeviceInfo(BaseModel):
    id: str
    name: str
    type: Literal["cuda", "cpu"]
    memory_gb: float | None = None


class DeviceList(BaseModel):
    devices: list[DeviceInfo]
