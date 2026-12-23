"""Subtitle injection into video files with FFmpeg.

Two modes:
- "soft": mux the subtitles as a selectable track without re-encoding
  (-c copy for audio/video), so the original quality is kept.
- "burn": render the subtitles into the picture (needs libass).

The output is always MP4; the original upload is never modified.
"""

import shutil
import subprocess
from pathlib import Path

FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"
TIMEOUT_SECONDS = 1800

SOFT_CODECS = {
    "mp4": "mov_text",
    "m4v": "mov_text",
    "mov": "mov_text",
    "mkv": "srt",
    "webm": "webvtt",
    "avi": "srt",
}


class SubtitleError(RuntimeError):
    """Raised when FFmpeg cannot produce the subtitled video."""


def ffmpeg_available() -> bool:
    return shutil.which(FFMPEG) is not None


def _run(args: list[str], cwd: Path | None = None) -> None:
    try:
        result = subprocess.run(
            args, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, cwd=str(cwd) if cwd else None
        )
    except FileNotFoundError as exc:  # pragma: no cover - environment dependent
        raise SubtitleError("FFmpeg is not installed or not on PATH") from exc
    except subprocess.TimeoutExpired as exc:  # pragma: no cover - slow input
        raise SubtitleError("FFmpeg timed out while writing the subtitled video") from exc
    if result.returncode != 0:
        detail = (result.stderr or "").strip().splitlines()
        tail = " | ".join(detail[-3:]) if detail else f"exit code {result.returncode}"
        raise SubtitleError(f"FFmpeg failed: {tail}")


def _escape_filter_name(name: str) -> str:
    # Characters with meaning inside an ffmpeg filter argument list.
    for char in ("\\", "'", ":", ",", "[", "]", ";"):
        name = name.replace(char, "\\" + char)
    return name


def inject_subtitles(
    source: Path,
    subtitles: Path,
    destination: Path,
    mode: str = "soft",
    subtitle_format: str = "srt",
    source_extension: str = ".mp4",
) -> None:
    """Write `source` + `subtitles` into `destination` (MP4)."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.unlink(missing_ok=True)

    if mode == "burn":
        # Run from the subtitle folder: this FFmpeg build rejects an absolute
        # Windows path with an escaped drive colon in the subtitles filter.
        _run(
            [
                FFMPEG,
                "-y",
                "-i",
                str(source),
                "-vf",
                f"subtitles={_escape_filter_name(subtitles.name)}",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
                str(destination),
            ],
            cwd=subtitles.parent,
        )
    else:
        codec = SOFT_CODECS.get(source_extension.lstrip(".").lower(), "mov_text")
        _run(
            [
                FFMPEG,
                "-y",
                "-i",
                str(source),
                "-i",
                str(subtitles),
                "-map",
                "0",
                "-map",
                "1:0",
                "-c",
                "copy",
                "-c:s",
                codec,
                "-metadata:s:s:0",
                "language=eng",
                "-metadata:s:s:0",
                "title=Transcript",
                "-movflags",
                "+faststart",
                str(destination),
            ]
        )

    if not destination.exists() or destination.stat().st_size == 0:
        raise SubtitleError("FFmpeg produced no output")


def pack_audio_as_video(
    source: Path,
    subtitles: Path | None,
    destination: Path,
    subtitle_format: str = "srt",
) -> None:
    """Pack an audio file into an MP4 with a plain black video canvas.

    The canvas carries no picture; subtitles are written over it by the player
    (and are also muxed as a soft track when `subtitles` is given).
    """
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.unlink(missing_ok=True)

    args = [
        FFMPEG,
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=1280x720:r=25",
        "-i",
        str(source),
    ]
    if subtitles is not None:
        args += ["-i", str(subtitles)]
    args += ["-map", "0:v:0", "-map", "1:a:0"]
    if subtitles is not None:
        args += ["-map", "2:0"]
    args += [
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-tune",
        "stillimage",
        "-crf",
        "30",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
    ]
    if subtitles is not None:
        args += [
            "-c:s",
            "mov_text",
            "-metadata:s:s:0",
            "language=eng",
            "-metadata:s:s:0",
            "title=Transcript",
        ]
    args += ["-shortest", "-movflags", "+faststart", str(destination)]
    _run(args)

    if not destination.exists() or destination.stat().st_size == 0:
        raise SubtitleError("FFmpeg produced no output")


def burn_audio_as_video(
    source: Path,
    subtitles: Path,
    destination: Path,
) -> None:
    """Pack an audio file into a black-canvas MP4 with subtitles burned in.

    Used for audio recordings viewed as video with a custom ASS subtitle.
    """
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.unlink(missing_ok=True)

    # Run from the subtitle folder: this FFmpeg build rejects an absolute
    # Windows path with an escaped drive colon in the subtitles filter.
    _run(
        [
            FFMPEG,
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=black:s=1280x720:r=25",
            "-i",
            str(source),
            "-vf",
            f"subtitles={_escape_filter_name(subtitles.name)}",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-tune",
            "stillimage",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(destination),
        ],
        cwd=subtitles.parent,
    )

    if not destination.exists() or destination.stat().st_size == 0:
        raise SubtitleError("FFmpeg produced no output")


def has_subtitle_stream(path: Path) -> bool:
    """True when the file contains at least one subtitle stream."""
    try:
        result = subprocess.run(
            [
                FFPROBE,
                "-v",
                "error",
                "-select_streams",
                "s",
                "-show_entries",
                "stream=index",
                "-of",
                "csv=p=0",
                str(path),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):  # pragma: no cover
        return False
    return result.returncode == 0 and bool(result.stdout.strip())
