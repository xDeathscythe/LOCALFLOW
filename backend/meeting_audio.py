"""One channel of a meeting as the recognizer needs it."""
from pathlib import Path


def meeting_audio(path: Path):
    import numpy as np
    from faster_whisper.audio import decode_audio

    samples = decode_audio(str(path), sampling_rate=16_000)
    # Smooth local gain keeps quiet voices audible next to a close microphone.
    frames = samples.size // 800
    if frames >= 15:
        rms = np.std(samples[:frames * 800].reshape(frames, 800), axis=1)
        level = np.sqrt(np.convolve(rms ** 2, np.ones(15) / 15, "same"))
        gain = np.clip(0.09 / np.maximum(level, 0.006), 1, 14)
        samples = np.tanh(samples * np.interp(np.arange(samples.size), np.arange(frames) * 800 + 400, gain))
    return samples.astype(np.float32)
