from services.exports import build_export, split_segments


def _seg(start, end, speaker, text, words=None):
    return {"start": start, "end": end, "speaker": speaker, "text": text, "words": words or []}


def test_split_segments_keeps_short_segments():
    cues = split_segments([_seg(0.0, 1.5, "SPEAKER_00", "  short text  ")])
    assert cues == [{"start": 0.0, "end": 1.5, "speaker": "SPEAKER_00", "text": "short text"}]


def test_split_segments_splits_long_segments_like_splitSegments_ts():
    words = [{"word": f"w{i}", "start": float(i), "end": float(i) + 0.5} for i in range(9)]
    cues = split_segments([_seg(0.0, 9.0, "SPEAKER_01", "ignored", words)])
    # 9 words -> chunkCount 2 -> chunkSize 5 -> 5 + 4
    assert [len(c["text"].split()) for c in cues] == [5, 4]
    assert cues[0]["start"] == 0.0 and cues[0]["end"] == 4.5
    assert cues[1]["start"] == 5.0 and cues[1]["end"] == 8.5
    assert all(c["speaker"] == "SPEAKER_01" for c in cues)


def test_srt_matches_save_ts_rules():
    transcript = {"segments": [_seg(1.0, 2.5, "SPEAKER_00", "Hello there")]}
    content = build_export(transcript, "srt", {"SPEAKER_00": "Alice"})
    assert content == (
        "1\r\n"
        "00:00:01,500 --> 00:00:03,000\r\n"
        "Alice : Hello there\r\n"
        "\r\n"
    )


def test_vtt_header_and_timestamps():
    transcript = {"segments": [_seg(0.0, 1.0, "SPEAKER_00", "Hi")]}
    content = build_export(transcript, "vtt")
    assert content.startswith("WEBVTT\r\n\r\n")
    assert "00:00:00.500 --> 00:00:01.500\r\nSPEAKER_00 : Hi\r\n" in content


def test_ass_script_structure():
    transcript = {"segments": [_seg(1.0, 2.0, "SPEAKER_00", "Hi")]}
    content = build_export(transcript, "ass")
    assert "[Script Info]" in content
    assert "ScriptType: v4.00+" in content
    assert "[V4+ Styles]" in content
    assert "[Events]" in content
    assert "Dialogue: 0,0:00:01.50,0:00:02.50,DefaultVCD, NTP,0000,0000,0000,,SPEAKER_00 : Hi\r\n" in content


def test_txt_and_md():
    transcript = {"segments": [_seg(0.0, 1.0, "SPEAKER_00", "One"), _seg(1.0, 2.0, "SPEAKER_01", "Two")]}
    names = {"SPEAKER_00": "Alice", "SPEAKER_01": "Bob"}
    assert build_export(transcript, "txt", names) == "Alice: One\nBob: Two"
    assert build_export(transcript, "md", names) == "**Alice:** One\n\n**Bob:** Two"


def test_unknown_format_raises():
    try:
        build_export({"segments": []}, "pdf")
    except ValueError as exc:
        assert "Unsupported" in str(exc)
    else:
        raise AssertionError("expected ValueError")
