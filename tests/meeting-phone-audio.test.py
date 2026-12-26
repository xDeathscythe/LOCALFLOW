"""Synthetic phone containers through both desktop recognizers and speaker input."""
from pathlib import Path
import sys
import tempfile

import av
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from meeting_audio import meeting_audio
from meeting_speakers import audio_blocks
from onnx_stt import decode_audio


with tempfile.TemporaryDirectory() as directory:
    for ext, container, codec in (("m4a", "ipod", "aac"), ("aac", "adts", "aac"),
                                  ("caf", "caf", "pcm_s16le"), ("3gp", "3gp", "aac")):
        path = Path(directory) / f"Meeting room.{ext}"
        with av.open(str(path), "w", format=container) as target:
            stream = target.add_stream(codec, rate=16000)
            stream.layout = "mono"
            samples = (np.sin(np.arange(32000) * .07) * 14000).astype(np.int16)
            frame = av.AudioFrame.from_ndarray(samples[None, :], format="s16", layout="mono")
            frame.sample_rate = 16000
            for packet in (*stream.encode(frame), *stream.encode(None)):
                target.mux(packet)
        for data in (meeting_audio(path), decode_audio(path)[0], np.concatenate(list(audio_blocks(str(path))))):
            assert 31000 < data.size < 35000 and np.max(np.abs(data)) > .1, ext
        print(ext, "decoded")
