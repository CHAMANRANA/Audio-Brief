from services.talktime import compute_talk_time


def test_talk_time_sums_and_percentages():
    transcript = {
        "segments": [
            {"start": 0.0, "end": 3.0, "speaker": "SPEAKER_00", "text": "a"},
            {"start": 3.0, "end": 4.0, "speaker": "SPEAKER_01", "text": "b"},
            {"start": 4.0, "end": 5.0, "speaker": "SPEAKER_00", "text": "c"},
        ]
    }
    items = compute_talk_time(transcript)
    assert items[0] == {"speaker": "SPEAKER_00", "seconds": 4.0, "percent": 80.0}
    assert items[1] == {"speaker": "SPEAKER_01", "seconds": 1.0, "percent": 20.0}


def test_talk_time_empty():
    assert compute_talk_time(None) == []
    assert compute_talk_time({"segments": []}) == []
