"""Warm the selected Whisper model without changing its size or downloading it."""
import platform
import sys


class MetalError(RuntimeError):
    """A device operation failed. The worker can retry this job on CPU."""


class MetalInference:
    """Restrict retries to accelerator calls, never bad audio, cleanup or cancellation."""

    def __init__(self, engine):
        self.engine = engine

    def __getattr__(self, name):
        return getattr(self.engine, name)

    def _run(self, operation, *args, **kwargs):
        try:
            return operation(*args, **kwargs)
        except RuntimeError as error:
            raise MetalError(str(error)) from error

    def encode(self, *args, **kwargs):
        return self._run(self.engine.encode, *args, **kwargs)

    def detect_language(self, *args, **kwargs):
        return self._run(self.engine.detect_language, *args, **kwargs)

    def generate(self, *args, **kwargs):
        return self._run(self.engine.generate, *args, **kwargs)


def use_metal(requested, device, compute_type):
    # Keep Base on CPU. Both Metal precisions lost Croatian words in the replay.
    return (requested != "base" and sys.platform == "darwin" and platform.machine() == "arm64"
            and device == compute_type == "auto"
            and int(platform.mac_ver()[0].split(".")[0] or 0) >= 15)


def warm(model):
    import numpy as np
    from faster_whisper.vad import get_speech_timestamps

    silence = np.zeros(16000, dtype=np.float32)
    segments, _ = model.transcribe(silence, language=None, vad_filter=False,
                                  beam_size=1, best_of=1, temperature=0, max_new_tokens=1,
                                  no_speech_threshold=None, condition_on_previous_text=False)
    for _ in segments:
        pass
    get_speech_timestamps(silence)
    return model


def load_profile(requested, device, compute_type, download_root, bundled_root, progress):
    from faster_whisper import WhisperModel
    from model_downloads import whisper_path

    source = whisper_path(requested, download_root, bundled_root)
    model = None
    if use_metal(requested, device, compute_type):
        try:
            import ctranslate2
            if ctranslate2.get_mps_device_count() > 0:
                progress(f"Preparing Whisper {requested} on Apple GPU")
                model = warm(WhisperModel(source, device="mps", compute_type="float16", local_files_only=True))
                model.model = MetalInference(model.model)
        except Exception as error:
            from host_cleanup import check_cancelled
            check_cancelled()
            progress(f"Apple GPU unavailable ({type(error).__name__}), using CPU")
        device = "cpu"
    if model is None:
        progress(f"Preparing Whisper {requested} on {device.upper()}")
        model = warm(WhisperModel(source, device=device, compute_type=compute_type, local_files_only=True))
    return model, {"model": requested, "device": model.model.device,
                   "computeType": model.model.compute_type}
