"""Custom-formatted ASS subtitles via OpenRouter.

The model designs a per-speaker style plan (ASS styles plus optional override
tag prefixes) from the user's free-form style request. The backend applies that
plan to the original cues, so the spoken text, timings and cue count can never
change — only the formatting does.
"""

import re
from typing import Any

from schemas import AssStyle, AssStylePlan
from services import analysis, exports

SYSTEM_PROMPT = (
    "You are an expert in ASS (Advanced SubStation Alpha) subtitle styling. "
    "You design per-speaker subtitle styles from a user's style request and return "
    "a JSON style plan. You never rewrite the subtitles themselves: the application "
    "applies your styles to the original cues, so text and timings are untouched. "
    "Return JSON only, with no markdown fences and no commentary."
)

SCHEMA_HINT = """Return JSON with exactly these keys:
{
  "styles": [
    {
      "name": "Host",
      "fontname": "Arial",
      "fontsize": 32,
      "primary_colour": "&H0000FFFF",
      "secondary_colour": "&H0000FFFF",
      "outline_colour": "&H00000000",
      "back_colour": "&H80000000",
      "bold": true,
      "italic": false,
      "underline": false,
      "strikeout": false,
      "scale_x": 100,
      "scale_y": 100,
      "spacing": 0,
      "angle": 0,
      "border_style": 1,
      "outline": 2,
      "shadow": 1,
      "alignment": 8,
      "margin_l": 20,
      "margin_r": 20,
      "margin_v": 30,
      "encoding": 0,
      "prefix": "{\\\\pos(640,80)}"
    }
  ],
  "speaker_styles": {"SPEAKER_00": "Host", "SPEAKER_01": "Guest"}
}
Rules:
- Colours are ASS colours in &HAABBGGRR hex: AA is alpha (00 opaque, FF transparent),
  then BB GG RR. Examples: yellow &H0000FFFF, cyan &H00FFFF00, red &H000000FF,
  green &H0000FF00, white &H00FFFFFF, black &H00000000.
- alignment is a numpad position: 1-3 bottom (left/center/right), 4-6 middle, 7-9 top.
- margin_v is the distance from the top (alignment 7-9) or bottom (alignment 1-3) edge.
- prefix is optional ASS override tags applied to every line of that style, for
  example "{\\an8\\pos(640,60)}" or "{\\fad(150,150)}". It may contain only {...}
  override blocks and nothing else.
- The script is rendered on a 1280x720 reference canvas and scaled to the video,
  so \\pos(x,y) coordinates are relative to 1280x720 (centre x = 640).
- Every speaker label listed by the user must appear in speaker_styles, mapped to a
  style name from styles.
- Style names must be short and must not contain commas."""

SAMPLE_CUES = 12


def _sample_lines(captions: list[dict[str, Any]]) -> list[str]:
    lines = []
    for cue in captions[:SAMPLE_CUES]:
        lines.append(
            f"[{cue['index']}] {exports._ass_time(cue['start'])}-{exports._ass_time(cue['end'])} "
            f"{cue['text']}"
        )
    return lines


def _speakers_in_order(transcript: dict[str, Any]) -> list[str]:
    speakers: list[str] = []
    for seg in transcript.get("segments") or []:
        speaker = seg.get("speaker")
        if speaker and speaker not in speakers:
            speakers.append(speaker)
    return speakers


def _speaker_list(transcript: dict[str, Any], speaker_names: dict[str, str] | None) -> str:
    names = speaker_names or {}
    lines = []
    for speaker in _speakers_in_order(transcript):
        display = names.get(speaker)
        if display and display != speaker:
            lines.append(f"{speaker} (currently shown as '{display}')")
        else:
            lines.append(speaker)
    return "\n".join(lines) or "(no speaker labels)"


def _style_line(style: AssStyle) -> str:
    return (
        f"Style: {style.name},{style.fontname},{style.fontsize},{style.primary_colour},"
        f"{style.secondary_colour},{style.outline_colour},{style.back_colour},"
        f"{-1 if style.bold else 0},{'-1' if style.italic else 0},"
        f"{'-1' if style.underline else 0},{'-1' if style.strikeout else 0},"
        f"{style.scale_x},{style.scale_y},{style.spacing:.2f},{style.angle:.2f},"
        f"{style.border_style},{style.outline:.2f},{style.shadow:.2f},{style.alignment},"
        f"{style.margin_l},{style.margin_r},{style.margin_v},{style.encoding}"
    )


def build_styled_ass(
    transcript: dict[str, Any],
    speaker_names: dict[str, str] | None,
    plan: AssStylePlan,
) -> str:
    """Apply a style plan to the original cues; text and timings are untouched."""
    captions = exports.caption_cues(transcript, speaker_names)
    styles = {style.name: style for style in plan.styles}
    default_style = plan.styles[0]
    names = speaker_names or {}

    # The plan maps raw speaker labels (SPEAKER_00) to style names; captions
    # carry the display name, so resolve both to the same style.
    by_display: dict[str, AssStyle] = {}
    for raw in _speakers_in_order(transcript):
        display = names.get(raw, raw)
        style_name = plan.speaker_styles.get(raw) or plan.speaker_styles.get(display, "")
        by_display[display] = styles.get(style_name, default_style)
    for key, style_name in plan.speaker_styles.items():
        if key not in by_display and style_name in styles:
            by_display[key] = styles[style_name]

    lines = [
        "[Script Info]",
        "; Script generated by subsrt ",
        "ScriptType: v4.00+",
        "PlayResX: 1280",
        "PlayResY: 720",
        "Collisions: Normal",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
        "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ]
    lines += [_style_line(style) for style in plan.styles]
    lines += [
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for cue in captions:
        style = by_display.get(cue.get("speaker") or "", default_style)
        text = f"{style.prefix}{cue['text']}" if style.prefix else cue["text"]
        lines.append(
            f"Dialogue: 0,{exports._ass_time(cue['start'])},{exports._ass_time(cue['end'])},"
            f"{style.name}, NTP,0000,0000,0000,,{text}"
        )
    return "\r\n".join(lines) + "\r\n"


async def generate_custom_ass(
    transcript: dict[str, Any],
    speaker_names: dict[str, str] | None,
    instructions: str,
    model: str,
) -> str:
    captions = exports.caption_cues(transcript, speaker_names)
    if not captions:
        raise ValueError("Transcript is empty; nothing to style")
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                f"{SCHEMA_HINT}\n\nSTYLE REQUEST:\n{instructions.strip()}\n\n"
                f"SPEAKERS:\n{_speaker_list(transcript, speaker_names)}\n\n"
                f"SAMPLE OF THE SUBTITLE CUES (speaker name is part of the text):\n"
                + "\n".join(_sample_lines(captions))
            ),
        },
    ]
    plan: AssStylePlan = await analysis._call_and_validate(messages, model, AssStylePlan)
    return build_styled_ass(transcript, speaker_names, plan)
