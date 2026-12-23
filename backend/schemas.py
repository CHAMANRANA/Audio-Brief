import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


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


class CustomSubtitleRequest(BaseModel):
    instructions: str = Field(min_length=1, max_length=4000)


ASS_COLOUR_RE = re.compile(r"^&H[0-9A-F]{6}([0-9A-F]{2})?$")
ASS_OVERRIDE_RE = re.compile(r"^(\{[^{}]*\})*$")


class AssStyle(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    fontname: str = Field(default="Arial", min_length=1, max_length=60)
    fontsize: int = Field(default=28, ge=8, le=200)
    primary_colour: str = Field(default="&H00FFFFFF")
    secondary_colour: str = Field(default="&H00FFFFFF")
    outline_colour: str = Field(default="&H00000000")
    back_colour: str = Field(default="&H80000000")
    bold: bool = False
    italic: bool = False
    underline: bool = False
    strikeout: bool = False
    scale_x: int = Field(default=100, ge=10, le=400)
    scale_y: int = Field(default=100, ge=10, le=400)
    spacing: float = Field(default=0, ge=-20, le=50)
    angle: float = Field(default=0, ge=-360, le=360)
    border_style: int = Field(default=1, ge=1, le=3)
    outline: float = Field(default=2, ge=0, le=20)
    shadow: float = Field(default=1, ge=0, le=20)
    alignment: int = Field(default=2, ge=1, le=9)
    margin_l: int = Field(default=30, ge=0, le=1000)
    margin_r: int = Field(default=30, ge=0, le=1000)
    margin_v: int = Field(default=30, ge=0, le=1000)
    encoding: int = Field(default=0, ge=0, le=255)
    prefix: str = Field(default="", max_length=200)

    @field_validator("name", "fontname")
    @classmethod
    def _no_commas_or_newlines(cls, value: str) -> str:
        value = value.strip()
        if "," in value or "\n" in value or "\r" in value:
            raise ValueError("must not contain commas or newlines")
        if not value:
            raise ValueError("must not be empty")
        return value

    @field_validator("primary_colour", "secondary_colour", "outline_colour", "back_colour")
    @classmethod
    def _normalize_colour(cls, value: str) -> str:
        value = value.strip().upper()
        if not ASS_COLOUR_RE.match(value):
            raise ValueError("must be an ASS colour like &H00RRGGBB or &HAABBGGRR")
        if len(value) == 8:
            value = "&H00" + value[2:]
        return value

    @field_validator("prefix")
    @classmethod
    def _override_tags_only(cls, value: str) -> str:
        value = value.strip()
        if not ASS_OVERRIDE_RE.match(value):
            raise ValueError("prefix may contain only {...} override blocks")
        return value


class AssStylePlan(BaseModel):
    styles: list[AssStyle] = Field(min_length=1, max_length=12)
    speaker_styles: dict[str, str] = Field(default_factory=dict)


class CustomSubtitleSummary(BaseModel):
    id: UUID
    name: str | None = None
    instructions: str
    model: str
    styles: list[str] = Field(default_factory=list)
    has_video: bool = False
    video_url: str | None = None
    created_at: datetime


class CustomSubtitleRename(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class CustomSubtitleList(BaseModel):
    items: list[CustomSubtitleSummary]


class CustomSubtitleOut(CustomSubtitleSummary):
    content: str
    filename: str


class CustomSubtitleApplyOut(BaseModel):
    video_url: str
    file_size: int
    created_at: datetime


class SpeakerSuggestion(BaseModel):
    speaker: str
    name: str | None = None
    reason: str | None = None

    @field_validator("name")
    @classmethod
    def _blank_names(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value or value.lower() in {"null", "none", "unknown", "n/a", "na", "-"}:
            return None
        return value


class SpeakerSuggestions(BaseModel):
    suggestions: list[SpeakerSuggestion] = Field(default_factory=list)


class IdentifySpeakersOut(BaseModel):
    suggestions: list[SpeakerSuggestion]
    model: str
