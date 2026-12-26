"""Serbian and English dictation. Select by audio and decoder scores only."""
from pathlib import Path
from types import SimpleNamespace

from host_cleanup import check_cancelled

RATE = 16_000


def speech_windows(audio, vad, padding):
    from faster_whisper.vad import get_speech_timestamps

    if not vad:
        for start in range(0, len(audio), 30 * RATE):
            yield start, min(start + 30 * RATE, len(audio))
        return

    spans = get_speech_timestamps(audio, min_silence_duration_ms=600,
                                  max_speech_duration_s=26, speech_pad_ms=padding)
    # Keep short fragments with nearby speech so the decoder has enough context.
    start = end = 0
    for span in spans:
        if end and (span["start"] - end >= 5 * RATE or span["end"] - start > 30 * RATE or
                    (end - start >= 3 * RATE and span["end"] - span["start"] >= 2 * RATE)):
            yield start, end
            end = 0
        if not end:
            start = span["start"]
        end = span["end"]
    if end:
        yield start, end


def language_windows(request_id, model, audio, vad, padding):
    pending = None
    for start, end in speech_windows(audio, vad, padding):
        check_cancelled(request_id)
        _, _, probabilities = model.detect_language(audio=audio[start:end])
        scores = dict(probabilities)
        # Whisper often distributes Serbian speech across these related codes.
        sr = sum(scores.get(code, 0) for code in ("sr", "hr", "bs"))
        en = scores.get("en", 0)
        language = "sr" if sr > en else "en"
        confidence = max(sr, en)
        # Do not let a neighboring phrase overrule a disputed language boundary.
        if confidence < 4 * min(sr, en):
            if pending:
                yield pending
                pending = None
            yield start, end, language, confidence
            continue
        if pending:
            left, right, previous, certainty = pending
            if language == previous and end - left <= 28 * RATE and start - right < 5 * RATE:
                start, confidence = left, min(confidence, certainty)
            else:
                yield pending
        pending = start, end, language, confidence
    if pending:
        yield pending


def decode_window(request_id, model, audio, options, first, confidence):
    def decode(language):
        check_cancelled(request_id)
        stream, _ = model.transcribe(audio, language=language, **options)
        segments = []
        for segment in stream:
            check_cancelled(request_id)
            if segment.text.strip():
                segments.append(segment)
        tokens = sum(len(s.tokens) for s in segments)
        score = sum(s.avg_logprob * len(s.tokens) for s in segments) / tokens if tokens else -float("inf")
        return score, language, segments

    best = decode(first)
    # Compare full readings on weak audio evidence or poor token probabilities.
    if confidence < 0.75 or best[0] < -0.5:
        alternative = decode("en" if first == "sr" else "sr")
        if alternative[0] > best[0]:
            best = alternative
    return best[1], best[2]


def transcribe(request_id, model, path: Path, options, vad, padding):
    from faster_whisper.audio import decode_audio

    audio = decode_audio(str(path))
    segments = []
    languages = set()
    for start, end, first, confidence in language_windows(request_id, model, audio, vad, padding):
        language, selected = decode_window(request_id, model, audio[start:end], options, first, confidence)
        for segment in selected:
            languages.add(language)
            segment.start = min(end / RATE, start / RATE + segment.start)
            segment.end = min(end / RATE, start / RATE + segment.end)
            segments.append(segment)
    language = next(iter(languages)) if len(languages) == 1 else "sr-en"
    return segments, SimpleNamespace(language=language, duration=len(audio) / RATE)
