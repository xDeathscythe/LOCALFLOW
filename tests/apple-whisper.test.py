"""Device selection and recovery with no models, downloads or hardware needed."""
import os
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import whisper_runtime
import worker

with patch.object(sys, "platform", "darwin"), patch("platform.machine", return_value="arm64"), \
     patch("platform.mac_ver", return_value=("15.2", (), "")):
    assert whisper_runtime.use_metal("auto", "auto", 1)
    for settings in [("cpu", "auto", 1), ("auto", "int8", 1), ("auto", "auto", 5)]:
        assert not whisper_runtime.use_metal(*settings)
    with patch("platform.machine", return_value="x86_64"):
        assert not whisper_runtime.use_metal("auto", "auto", 1)
    with patch("platform.mac_ver", return_value=("13.6", (), "")):
        assert not whisper_runtime.use_metal("auto", "auto", 1)
with patch.object(sys, "platform", "win32"):
    assert not whisper_runtime.use_metal("auto", "auto", 1)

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
