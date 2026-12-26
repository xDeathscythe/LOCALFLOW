"""Device selection and recovery with no models, downloads or hardware needed."""
import os
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import whisper_runtime
import worker

with patch.object(sys, "platform", "darwin"), patch("platform.machine", return_value="arm64"), \
     patch("platform.mac_ver", return_value=("15.2", (), "")):
    assert whisper_runtime.use_metal("large-v3", "auto", "auto")
    assert not whisper_runtime.use_metal("base", "auto", "auto")
    for settings in [("cpu", "auto"), ("auto", "int8")]:
        assert not whisper_runtime.use_metal("small", *settings)
    with patch("platform.machine", return_value="x86_64"):
        assert not whisper_runtime.use_metal("large-v3", "auto", "auto")
    with patch("platform.mac_ver", return_value=("13.6", (), "")):
        assert not whisper_runtime.use_metal("large-v3", "auto", "auto")
with patch.object(sys, "platform", "win32"):
    assert not whisper_runtime.use_metal("large-v3", "auto", "auto")

# Run real selection and recovery with a fake binary extension on both CI platforms.
for fail_at in (None, "load", "warmup"):
    devices = []
    def create(source, *, device, compute_type, local_files_only):
        assert source == "same-download" and local_files_only
        devices.append((device, compute_type))
        if device == "mps" and fail_at == "load":
            raise RuntimeError("no Metal library")
        return SimpleNamespace(model=SimpleNamespace(device=device, compute_type=compute_type))

    def warm(model):
        if model.model.device == "mps" and fail_at == "warmup":
            raise RuntimeError("GPU unavailable")
        return model

    with patch.dict(sys.modules, {"ctranslate2": SimpleNamespace(get_mps_device_count=lambda: 1),
                                  "faster_whisper": SimpleNamespace(WhisperModel=create)}), \
         patch.object(whisper_runtime, "use_metal", return_value=True), \
         patch.object(whisper_runtime, "warm", side_effect=warm), \
         patch("model_downloads.whisper_path", return_value="same-download"):
        model, runtime = whisper_runtime.load_profile("large-v3", "auto", "auto", "", "", Mock())
        assert devices == [("mps", "float16")] + ([("cpu", "auto")] if fail_at else [])
        assert runtime["model"] == "large-v3" and runtime["device"] == devices[-1][0]
        if not fail_at:
            model.model.engine.generate = Mock(side_effect=RuntimeError("GPU unavailable"))
            try:
                model.model.generate(None, [])
            except whisper_runtime.MetalError:
                pass
            else:
                raise AssertionError("Device failure did not trigger fallback")

# A late GPU failure retries only recognition, keeps CPU warm, and pastes once.
result = dict(text="Blue notebook", segments=[], duration=2, language="en")
cpu = object()
with patch.dict(os.environ, {"LOCALFLOW_WHISPER_MODEL": "small", "LOCALFLOW_WHISPER_DEVICE": "auto"}), \
     patch.object(worker, "transcribe_audio", side_effect=[whisper_runtime.MetalError(), result]) as transcribe, \
     patch.object(whisper_runtime, "load_profile", return_value=(cpu, dict(model="small", device="cpu"))) as load, \
     patch.object(worker, "emit") as emit:
    worker.handle_transcribe({"id": "test", "params": {"path": "sample.wav", "options": {"cleanupLevel": "none"}}})
    assert transcribe.call_count == 2
    assert worker.load_whisper_model("next") is cpu
    assert load.call_count == 1 and load.call_args.args[1] == "cpu"
    assert [x.args[0]["type"] for x in emit.call_args_list].count("result") == 1

with patch.object(worker, "transcribe_audio", side_effect=whisper_runtime.MetalError()), \
     patch.object(worker, "check_cancelled", side_effect=RuntimeError("cancelled")), \
     patch.object(worker, "load_whisper_model") as load:
    try:
        worker.handle_transcribe({"id": "cancel"})
    except RuntimeError as error:
        assert str(error) == "cancelled"
    else:
        raise AssertionError("Cancelled job was retried")
    load.assert_not_called()
print("APPLE_SPEECH_SELECTION_AND_FALLBACK_OK")
