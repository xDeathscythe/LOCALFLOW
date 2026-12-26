from __future__ import annotations

import os
from pathlib import Path
from typing import Any


ONNX_STT_MODELS = {
    "nemo-parakeet-tdt-0.6b-v3": "Parakeet TDT 0.6B V3",
    "nemo-canary-1b-v2": "Canary 1B V2",
}
CANARY_LANGUAGE_CODES = {"sr": "hr", "en": "en", "auto": "en"}
CANARY_LANGUAGES = ["bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt", "mt", "pl", "pt", "ro", "sk", "sl", "es", "sv", "ru", "uk"]

# Average log probability of a Canary text below which none of the languages tried was the spoken one.
TRANSLATING = -0.15


def is_onnx_stt_model(model_name: str) -> bool:
    return model_name in ONNX_STT_MODELS


def model_label(model_name: str) -> str:
    return ONNX_STT_MODELS[model_name]


def model_cache_root() -> str:
    configured = os.environ.get("HUGGINGFACE_HUB_CACHE") or os.environ.get("HF_HUB_CACHE")
    if configured:
        return configured
    hf_home = os.environ.get("HF_HOME")
    return str(Path(hf_home) / "hub") if hf_home else str(Path.home() / ".cache" / "huggingface" / "hub")


def load_model(model_name: str):
    # The public load_model() of 0.12 cannot be told to stay offline.
    from onnx_asr.loader import Manager

    if model_name not in ONNX_STT_MODELS:
        raise ValueError(f"Unsupported ONNX STT model: {model_name}")
    quantization = os.environ.get("LOCALFLOW_ONNX_STT_QUANTIZATION", "int8").strip() or "int8"
    return Manager().create_asr(model_name, quantization=quantization, offline=True)


def decode_audio(audio_path: Path) -> tuple[np.ndarray, float]:
    import av
    import numpy as np

    chunks: list[np.ndarray] = []
    resampler = av.AudioResampler(format="flt", layout="mono", rate=16_000)
    with av.open(str(audio_path)) as container:
        if not container.streams.audio:
            raise ValueError(f"Audio file has no audio stream: {audio_path}")
        for frame in container.decode(container.streams.audio[0]):
            for converted in resampler.resample(frame):
                chunks.append(converted.to_ndarray().reshape(-1))
        for converted in resampler.resample(None):
            chunks.append(converted.to_ndarray().reshape(-1))
    waveform = np.concatenate(chunks).astype(np.float32, copy=False) if chunks else np.empty(0, dtype=np.float32)
    return waveform, len(waveform) / 16_000


def transcribe(model: Any, model_name: str, audio_path: Path, language: str, speech_pad_ms: int) -> dict[str, Any]:
    waveform, duration = decode_audio(audio_path)
    if waveform.size == 0:
        return {"text": "", "language": language, "duration": 0.0, "segments": []}

    options: dict[str, Any] = {}
    detected_language = language
    if model_name == "nemo-canary-1b-v2":
        detected_language = CANARY_LANGUAGE_CODES[language]
        options = {"language": detected_language, "target_language": detected_language, "pnc": True}

    if duration <= 20:
        text = model.recognize(waveform, sample_rate=16_000, **options).strip()
        segments = [{"start": 0.0, "end": duration, "text": text}] if text else []
    else:
        from onnx_asr.loader import Manager

        vad = Manager().create_vad("silero", offline=True)
        results = model.with_vad(vad, batch_size=1, max_speech_duration_s=20, speech_pad_ms=speech_pad_ms).recognize(
            waveform,
            sample_rate=16_000,
            **options,
        )
        segments = [
            {"start": segment.start, "end": segment.end, "text": segment.text.strip()}
            for segment in results
            if segment.text.strip()
        ]
        text = " ".join(segment["text"] for segment in segments).strip()

    return {"text": text, "language": detected_language, "duration": duration, "segments": segments}


def canary_codes(languages: list[str]) -> dict[str, str]:
    """The Canary code of each language. Serbian is not among them, its closest relative is."""
    from meeting_speech import relatives
    found: dict[str, str] = {}
    for language in languages:
        code = language if language in CANARY_LANGUAGES else next((item for item in sorted(relatives(language), reverse=True) if item in CANARY_LANGUAGES), None)
        # Croatian and Serbian share one code; the first name wins.
        if code and code not in found.values():
            found[language] = code
    return found


def transcribe_meeting(model: Any, model_name: str, audio_path: Path, languages: list[str], familiar: list[str], heard: dict[str, float], check: Any, start: float | None = None) -> dict[str, Any]:
    """Canary translates speech into whatever language it is asked for, but is surest of itself in the
    spoken one. Parakeet writes the spoken language by itself and does not say which one that was."""
    import math
    from meeting_speech import decide, speech, window
    waveform, duration = decode_audio(audio_path)
    whole = None
    if start is not None:
        waveform, whole = window(waveform, start)
        duration = len(waveform) / 16_000
    stretches = speech(waveform)
    seconds = [(end - start) / 16_000 for start, end in stretches]
    canary, answers = model_name == "nemo-canary-1b-v2", {}

    def recognize(stretch: tuple[int, int], code: str | None) -> tuple[str, float]:
        if (stretch, code) not in answers:
            check()
            part = waveform[stretch[0]:stretch[1]]
            if not code:
                answers[stretch, code] = model.recognize(part, sample_rate=16_000).strip(), 0.0
            else:
                answer = model.with_timestamps().recognize(part, sample_rate=16_000, language=code, target_language=code, pnc=True)
                answers[stretch, code] = answer.text.strip(), sum(answer.logprobs) / len(answer.logprobs) if answer.logprobs else -1.0
        return answers[stretch, code]

    found: list[dict[str, float]] = []
    if canary and stretches:
        total = sum(heard.values())
        codes = canary_codes(languages or [*familiar, *(code for code, amount in heard.items() if amount > 0.05 * total), "en"]) or {"en": "en"}
        longest = max(stretches, key=lambda stretch: stretch[1] - stretch[0])
        if not languages and max(recognize(longest, code)[1] for code in codes.values()) < TRANSLATING:
            other = max(CANARY_LANGUAGES, key=lambda code: recognize(longest, code)[1])
            codes = canary_codes([*codes, other])
        for stretch in stretches:
            sure = {language: math.exp(20 * recognize(stretch, code)[1]) for language, code in codes.items()}
            found.append({language: value / sum(sure.values()) for language, value in sure.items()})
        spoken = decide(found, seconds, list(codes), familiar, heard)
        texts = [recognize(stretch, codes[language])[0] for stretch, language in zip(stretches, spoken)]
    else:
        spoken = [languages[0] if len(languages) == 1 else "auto"] * len(stretches)
        texts = [recognize(stretch, None)[0] for stretch in stretches]
    segments = [{"start": start / 16_000, "end": end / 16_000, "text": text, "language": language} for (start, end), text, language in zip(stretches, texts, spoken) if text]
    evidence: dict[str, float] = {}
    for item, language, length in zip(found, spoken, seconds):
        evidence[language] = round(evidence.get(language, 0) + item[language] * length, 3)
    return {"text": " ".join(segment["text"] for segment in segments), "language": max(set(spoken), key=spoken.count) if spoken else "auto", "duration": duration, "segments": segments, "heard": evidence, **({"fileDuration": whole} if whole is not None else {})}
