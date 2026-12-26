"""Cross-platform offline smoke test with the packaged model and made-up samples."""
from pathlib import Path
import sys
import tempfile
import wave

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from meeting_speakers import MODEL, RATE, cluster, features, ort, separate

a, b = np.eye(2)
spans = [(100, 2100), (2200, 4200), (4300, 6300), (6400, 7200), (7300, 7700)]
assert [item[-1] for item in cluster(spans, [a, b, a, (a + b) / np.sqrt(2), None])] == [1, 2, 1, None, None]
options = ort.SessionOptions()
options.intra_op_num_threads = 1
model = ort.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
samples = np.random.default_rng(42).normal(0, .1, 2 * RATE).astype(np.float32)
embedding = model.run(None, {model.get_inputs()[0].name: features(samples)})[0]
assert embedding.size == 256 and np.isfinite(embedding).all()
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "silence.wav"
    with wave.open(str(path), "wb") as output:
        output.setparams((2, 2, 24000, 0, "NONE", ""))
        output.writeframes(bytes(24000 * 4 * 2))
    assert separate([{"path": str(path), "startMs": 500}]) == []
print("MEETING_SPEAKER_MODEL_OK")
