"""Offline speaker turns on the remote track. Only times and meeting-local numbers leave this process."""
import json
from pathlib import Path
import sys

import av
import numpy as np
import onnxruntime as ort
from faster_whisper.vad import VadOptions, get_speech_timestamps

RATE = 16000
# Be stricter when adding to a prototype. A weak match here could collapse two
# similar voices for the entire meeting. Replies never change the prototypes.
JOIN = 0.55
MATCH = 0.38
MARGIN = 0.08
MODEL = Path(__file__).resolve().parents[1] / "assets" / "wespeaker.onnx"
if not MODEL.exists():
    MODEL = MODEL.parents[1] / "runtime" / "speakers" / "wespeaker.onnx"


def audio_blocks(path):
    """Decode an upload just once, with bounded memory even for hours of video."""
    with av.open(path, metadata_errors="ignore") as source:
        resampler = av.AudioResampler(format="fltp", layout="mono", rate=RATE)
        parts, size = [], 0
        for frame in source.decode(audio=0):
            frame.pts = None
            for mono in resampler.resample(frame):
                parts.append(mono.to_ndarray()[0])
                size += mono.samples
            if size >= RATE * 120:
                yield np.concatenate(parts)
                parts, size = [], 0
        parts.extend(frame.to_ndarray()[0] for frame in resampler.resample(None))
        if parts:
            yield np.concatenate(parts)


# Kaldi-style log filterbanks, 25 ms frames at 10 ms intervals, 80 bins.
def filters():
    mel = 1127 * np.log1p(np.fft.rfftfreq(512, 1 / RATE) / 700)
    edges = np.linspace(1127 * np.log1p(20 / 700), mel[-1], 82)
    return np.maximum(0, 1 - np.abs(mel[:, None] - edges[None, 1:-1]) / (edges[1] - edges[0])).astype(np.float32)


BANK = filters()
WINDOW = (np.hanning(400) ** 0.85).astype(np.float32)


def features(audio):
    frames = np.lib.stride_tricks.sliding_window_view(audio * 32768, 400)[::160].copy()
    frames -= frames.mean(axis=1, keepdims=True)
    frames[:, 1:] -= 0.97 * frames[:, :-1]
    frames[:, 0] *= 0.03
    power = np.abs(np.fft.rfft(frames * WINDOW, n=512)) ** 2
    logs = np.log(np.maximum(power.astype(np.float32) @ BANK, 1.192e-7))
    return (logs - logs.mean(axis=0))[None, :, :]


def unit(vector):
    return vector / max(1e-8, np.linalg.norm(vector))


def cluster(spans, vectors):
    """Seed from longer turns, then compare short replies with the entire meeting.
    Keep the number of prototypes bounded instead of building a quadratic distance matrix."""
    centers, sums = [], []
    for i in sorted(range(len(spans)), key=lambda i: spans[i][0] - spans[i][1]):
        vector = vectors[i]
        if vector is None or spans[i][1] - spans[i][0] < 1200:
            continue
        scores = [float(center @ vector) for center in centers]
        if not scores or max(scores) < JOIN:
            if len(centers) < 64:
                centers.append(vector)
                sums.append(vector.copy())
        else:
            best = int(np.argmax(scores))
            sums[best] += vector
            centers[best] = unit(sums[best])
    labels, turns = {}, []
    for (start, end), vector in zip(spans, vectors):
        speaker = None
        if vector is not None and centers:
            scores = sorted(((float(center @ vector), i) for i, center in enumerate(centers)), reverse=True)
            score, best = scores[0]
            if score >= MATCH and (len(scores) == 1 or score - scores[1][0] >= MARGIN):
                speaker = labels.setdefault(best, len(labels) + 1)
        turns.append([start, end, speaker])
    return turns


def separate(files):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    model = ort.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])
    name = model.get_inputs()[0].name
    vad = VadOptions(min_silence_duration_ms=250, min_speech_duration_ms=150, speech_pad_ms=32, max_speech_duration_s=5)
    spans, vectors = [], []
    for file in files:
        offset = round(file["startMs"] * RATE / 1000)
        for audio in audio_blocks(file["path"]):
            for span in get_speech_timestamps(audio, vad):
                start, end = span["start"], span["end"]
                spans.append((round((offset + start) / 16), round((offset + end) / 16)))
                vector = None
                if end - start >= RATE * 0.65:
                    vector = unit(model.run(None, {name: features(audio[start:end])})[0].ravel())
                vectors.append(vector)
            offset += len(audio)
    return cluster(spans, vectors)


if __name__ == "__main__":
    print(json.dumps(separate(json.load(sys.stdin))))
