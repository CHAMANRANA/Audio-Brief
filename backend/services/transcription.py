"""WhisperX transcription / alignment / diarization.

Same pipeline as the original backend/main.py: whisperx.load_model ->
transcribe -> whisperx.align -> whisperx.diarize.DiarizationPipeline ->
assign_word_speakers. Models are loaded lazily on the first job and reloaded
when the compute settings (device, model, compute type) change.
"""

import gc
import os
import sys
import threading
from pathlib import Path
from typing import Any, Callable

from config import settings

_lock = threading.Lock()
_state: dict[str, Any] = {}
_prepared = False


def _add_env_dll_dirs() -> None:
    """Make conda env DLLs (e.g. nvrtc-builtins64_124.dll in <env>/bin) findable
    even when the backend is started without `conda activate whisperx`."""
    env_dir = Path(sys.executable).resolve().parent
    for candidate in (env_dir / "bin", env_dir / "Library" / "bin"):
        if not candidate.is_dir():
            continue
        os.environ["PATH"] = str(candidate) + os.pathsep + os.environ.get("PATH", "")
        try:
            os.add_dll_directory(str(candidate))
        except (AttributeError, OSError):
            pass


def _prepare_whisperx() -> None:
    global _prepared
    if _prepared:
        return

    _add_env_dll_dirs()
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

    import torch
    import huggingface_hub

    # PyTorch 2.6+ needs weights_only=False for old checkpoints
    _load = torch.load
    torch.load = lambda *a, **k: _load(*a, **{**k, "weights_only": False})

    # huggingface_hub renamed use_auth_token -> token
    _dl = huggingface_hub.hf_hub_download

    def _hf(*a, **k):
        if "use_auth_token" in k:
            k["token"] = k.pop("use_auth_token")
        return _dl(*a, **k)

    huggingface_hub.hf_hub_download = _hf
    _prepared = True


def clear_model_cache() -> None:
    """Drop loaded models so the next job reloads them with new settings."""
    with _lock:
        _state.clear()
    gc.collect()
    try:
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass


def _config_key(device: str, model_name: str, compute_type: str) -> tuple[str, str, str]:
    return (device, model_name, compute_type)


def _ct2_device(device: str) -> tuple[str, int]:
    """CTranslate2 (faster-whisper) rejects "cuda:N"; it wants "cuda" + device_index."""
    if device.startswith("cuda"):
        parts = device.split(":", 1)
        index = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
        return "cuda", index
    return device, 0


def _get_models(device: str, model_name: str, compute_type: str, language: str | None) -> dict[str, Any]:
    with _lock:
        key = _config_key(device, model_name, compute_type)
        if _state.get("config_key") != key:
            _state.clear()
            _state["config_key"] = key
        if "model" not in _state:
            _prepare_whisperx()
            import whisperx

            ct2_device, device_index = _ct2_device(device)
            _state["model"] = whisperx.load_model(
                model_name,
                ct2_device,
                device_index=device_index,
                compute_type=compute_type,
                language=language,
            )
            _state["align"] = {}
        return _state


def _get_diarize_model(device: str, hf_token: str) -> Any:
    with _lock:
        if _state.get("diarize_device") != device or "diarize_model" not in _state:
            _prepare_whisperx()
            import whisperx

            _state["diarize_model"] = whisperx.diarize.DiarizationPipeline(
                token=hf_token, device=device
            )
            _state["diarize_device"] = device
        return _state["diarize_model"]


def _plain(o: Any) -> Any:
    if isinstance(o, dict):
        return {k: _plain(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_plain(v) for v in o]
    return o.item() if hasattr(o, "item") else o


def run_transcription(
    path: str,
    diarize: bool,
    language: str | None = None,
    on_stage: Callable[[str], None] | None = None,
    *,
    device: str | None = None,
    model_name: str | None = None,
    compute_type: str | None = None,
    batch_size: int | None = None,
    hf_token: str | None = None,
) -> dict[str, Any]:
    """Blocking; run in a worker thread. Returns the transcript payload."""
    _prepare_whisperx()
    import whisperx

    device = device or settings.whisper_device
    model_name = model_name or settings.whisper_model
    compute_type = compute_type or settings.whisper_compute_type
    batch_size = batch_size or settings.whisper_batch_size

    if device.startswith("cpu") and compute_type == "float16":
        compute_type = "int8"

    def stage(name: str) -> None:
        if on_stage:
            on_stage(name)

    models = _get_models(device, model_name, compute_type, language)
    stage("transcribing")
    audio = whisperx.load_audio(path)
    result = models["model"].transcribe(
        audio, batch_size=batch_size, language=language or None
    )
    lang = result.get("language", language or settings.whisper_language or "en")

    stage("aligning")
    if lang not in models["align"]:
        models["align"][lang] = whisperx.load_align_model(
            language_code=lang, device=device
        )
    amodel, ametadata = models["align"][lang]
    result = whisperx.align(result["segments"], amodel, ametadata, audio, device)

    segments = result["segments"]
    if diarize:
        if not hf_token:
            raise RuntimeError(
                "Hugging Face token is not configured. Add it in Configure > API tokens "
                "to use diarization."
            )
        os.environ["HF_TOKEN"] = hf_token
        os.environ["HUGGING_FACE_HUB_TOKEN"] = hf_token
        stage("diarizing")
        diarize_model = _get_diarize_model(device, hf_token)
        diarize_segments = diarize_model(audio)
        diarized_result = whisperx.assign_word_speakers(diarize_segments, result)
        segments = diarized_result["segments"]

    return {
        "language": lang,
        "segments": _plain(segments),
        "diarize": bool(diarize),
    }
