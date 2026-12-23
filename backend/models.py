from uuid import uuid4

from tortoise import fields
from tortoise.models import Model


class Recording(Model):
    id = fields.UUIDField(pk=True, default=uuid4)
    original_filename = fields.CharField(max_length=255)
    stored_filename = fields.CharField(max_length=255)
    file_type = fields.CharField(max_length=16)
    file_size = fields.BigIntField(default=0)
    duration_seconds = fields.FloatField(null=True)
    language = fields.CharField(max_length=16, null=True)
    diarize = fields.BooleanField(default=False)
    status = fields.CharField(max_length=16, default="queued")
    stage = fields.CharField(max_length=24, default="queued")
    error_message = fields.TextField(null=True)
    transcript = fields.JSONField(null=True)
    speaker_names = fields.JSONField(null=True)
    created_at = fields.DatetimeField(auto_now_add=True)
    updated_at = fields.DatetimeField(auto_now=True)
    completed_at = fields.DatetimeField(null=True)

    class Meta:
        table = "recordings"


class Analysis(Model):
    id = fields.UUIDField(pk=True, default=uuid4)
    recording = fields.ForeignKeyField(
        "models.Recording", related_name="analyses", on_delete=fields.CASCADE
    )
    kind = fields.CharField(max_length=32, default="overview")
    model = fields.CharField(max_length=128)
    transcript_hash = fields.CharField(max_length=64)
    result = fields.JSONField()
    created_at = fields.DatetimeField(auto_now_add=True)

    class Meta:
        table = "analyses"
        unique_together = (("recording", "kind", "transcript_hash"),)


class SubtitleExport(Model):
    id = fields.UUIDField(pk=True, default=uuid4)
    recording = fields.ForeignKeyField(
        "models.Recording", related_name="subtitle_exports", on_delete=fields.CASCADE
    )
    mode = fields.CharField(max_length=16, default="soft")
    subtitle_format = fields.CharField(max_length=8, default="srt")
    stored_filename = fields.CharField(max_length=255)
    file_size = fields.BigIntField(default=0)
    created_at = fields.DatetimeField(auto_now_add=True)

    class Meta:
        table = "subtitle_exports"


class CustomSubtitle(Model):
    """A generated custom-formatted ASS subtitle. Every generation is kept."""

    id = fields.UUIDField(pk=True, default=uuid4)
    recording = fields.ForeignKeyField(
        "models.Recording", related_name="custom_subtitles", on_delete=fields.CASCADE
    )
    name = fields.CharField(max_length=120, null=True)
    instructions = fields.TextField()
    model = fields.CharField(max_length=128)
    ass_content = fields.TextField()
    styles = fields.JSONField(null=True)
    video_filename = fields.CharField(max_length=255, null=True)
    video_size = fields.BigIntField(default=0)
    created_at = fields.DatetimeField(auto_now_add=True)

    class Meta:
        table = "custom_subtitles"


class Setting(Model):
    key = fields.CharField(pk=True, max_length=64)
    value = fields.JSONField()

    class Meta:
        table = "settings"


class Secret(Model):
    key = fields.CharField(pk=True, max_length=64)
    ciphertext = fields.TextField()
    updated_at = fields.DatetimeField(auto_now=True)

    class Meta:
        table = "secrets"
