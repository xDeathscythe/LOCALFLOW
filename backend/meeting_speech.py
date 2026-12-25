"""Speech recognition for meetings: every stretch of speech is decoded in its own language.

Whisper decodes a window in one language. Asked for the wrong one it does not fail, it translates or
invents. So the language is decided first, per stretch between pauses, from Whisper's own
probabilities, what the meeting has shown so far and the languages the user chose.
"""
from __future__ import annotations

import math
import zlib
from typing import Any, Callable

RATE = 16_000
# Language detection on a 10 s window costs a third of a full one. Below that Whisper guesses.
DETECT_SECONDS = 10
DECODE_SECONDS = 28
# Mutually intelligible languages that Whisper cannot tell apart reliably by sound. They count as one
# language while deciding what was spoken, and the meeting as a whole decides which of them it is.
RELATIVES = [{"sr", "hr", "bs"}, {"no", "nn", "da"}, {"cs", "sk"}, {"id", "ms"}, {"hi", "ur"}, {"bg", "mk"}, {"es", "gl"}, {"ca", "oc"}, {"tr", "az"}]
# Whisper heard far less Serbian and Bosnian than Croatian in training and leans that way. Measured on FLEURS.
LEAN = {"sr": 10.0, "bs": 3.0}
UNSURE = 0.003
SWITCH = math.log(0.15)
NEW_LANGUAGE = 0.02


def relatives(language: str) -> set[str]:
    return next((group for group in RELATIVES if language in group), {language})


def speech(audio) -> list[tuple[int, int]]:
    """Stretches of speech between pauses, short enough for one language window."""
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    found = get_speech_timestamps(audio, VadOptions(min_silence_duration_ms=300, min_speech_duration_ms=150, speech_pad_ms=150, max_speech_duration_s=DETECT_SECONDS))
    result: list[tuple[int, int]] = []
    for span in found:
        start, end = span["start"], span["end"]
        # A word on its own says little about its language; keep it with the speech next to it.
        if result and start - result[-1][1] < 0.6 * RATE and min(end - start, result[-1][1] - result[-1][0]) < 1.5 * RATE and end - result[-1][0] <= DETECT_SECONDS * RATE:
            result[-1] = (result[-1][0], end)
        else:
            result.append((start, end))
    return result


def probabilities(model: Any, audio, stretches: list[tuple[int, int]]) -> list[dict[str, float]]:
    import numpy as np
    frames = DETECT_SECONDS * 100
    result: list[dict[str, float]] = []
    for at in range(0, len(stretches), 4):
        windows = []
        for start, end in stretches[at:at + 4]:
            window = np.zeros(DETECT_SECONDS * RATE, np.float32)
            part = audio[start:end][:len(window)]
            window[:len(part)] = part
            windows.append(model.feature_extractor(window, padding=0)[:, :frames])
        for found in model.model.detect_language(model.encode(np.stack(windows))):
            result.append({token[2:-2]: probability for token, probability in found})
    return result


def spoken_member(group: set[str], heard: dict[str, float], familiar: set[str]) -> str:
    """Which of several related languages this meeting is in."""
    known = group & familiar
    if len(known) == 1:
        return next(iter(known))
    candidates = known or group
    return max(sorted(candidates), key=lambda language: heard.get(language, 0) * LEAN.get(language, 1))


def decide(found: list[dict[str, float]], seconds: list[float], languages: list[str], familiar: list[str], heard: dict[str, float]) -> list[str]:
    """The most likely sequence of languages. Short stretches follow their neighbours and the meeting."""
    total = dict(heard)
    for item, length in zip(found, seconds):
        for language, probability in item.items():
            total[language] = total.get(language, 0) + probability * length
    chosen, known = set(languages), set(familiar)
    member = {}
    for language in {language for item in found for language in item}:
        group = relatives(language)
        if not chosen:
            member[language] = spoken_member(group, total, known) if len(group) > 1 else language
        elif language in chosen:
            member[language] = language
        elif group & chosen:
            # Croatian heard where only Serbian was chosen is Serbian.
            member[language] = spoken_member(group & chosen, total, known)
    states = sorted(chosen or set(member.values()))
    if len(states) < 2:
        return (states or ["en"]) * len(found)
    before: dict[str, float] = {}
    for language, amount in heard.items():
        # The user's own languages survive a meeting's first, uncertain seconds.
        if language in member:
            before[member[language]] = before.get(member[language], 0) + amount
    for language in chosen | known:
        if language in states or language in member:
            language = member.get(language, language)
            before[language] = before.get(language, 0) + 5
    amount = sum(before.values()) + 1
    prior = {state: math.log(max(NEW_LANGUAGE, before.get(state, 0) / amount)) for state in states}
    score, path = {state: 0.0 for state in states}, {state: [] for state in states}
    for item, length in zip(found, seconds):
        belief: dict[str, float] = {}
        for language, probability in item.items():
            if language in member:
                belief[member[language]] = belief.get(member[language], 0) + probability
        weight = min(1.0, length / 2)
        best = max(states, key=lambda state: score[state])
        following, paths = {}, {}
        for state in states:
            origin = state if score[state] >= score[best] + SWITCH else best
            following[state] = score[origin] + (0 if origin == state else SWITCH) + weight * math.log(max(UNSURE, belief.get(state, 0))) + 0.5 * prior[state]
            paths[state] = [*path[origin], state]
        score, path = following, paths
    return path[max(states, key=lambda state: score[state])]


def decode(model: Any, audio, language: str, beam_size: int) -> list[dict[str, Any]]:
    """One encoder pass and one decode of at most 28 s; the library would decode a leftover tail again."""
    from faster_whisper.audio import pad_or_trim
    from faster_whisper.tokenizer import Tokenizer
    from faster_whisper.transcribe import get_suppressed_tokens
    import numpy as np
    seconds = len(audio) / RATE
    tokenizer = Tokenizer(model.hf_tokenizer, True, task="transcribe", language=language)
    tokens = list(tokenizer.sot_sequence)
    # No initial prompt: it does not improve the words, and noise makes Whisper write the prompt itself.
    encoded = model.encode(pad_or_trim(model.feature_extractor(np.asarray(audio))[:, :-1]))
    text, answer = "", None
    # Nobody says more than a dozen tokens a second: a decoder caught in a loop stops early and tries once more.
    for limits in ({}, {"no_repeat_ngram_size": 3, "repetition_penalty": 1.1}):
        answer = model.model.generate(encoded, [tokens], beam_size=beam_size, max_length=min(model.max_length, len(tokens) + 24 + int(seconds * 12)),
                                      return_scores=True, return_no_speech_prob=True, suppress_blank=True, max_initial_timestamp_index=50,
                                      suppress_tokens=get_suppressed_tokens(tokenizer, [-1]), **limits)[0]
        text = tokenizer.decode(answer.sequences_ids[0]).strip()
        raw = text.encode("utf-8")
        if not raw or len(raw) / len(zlib.compress(raw)) <= 2.4:
            break
    if not text or answer.no_speech_prob > 0.6 and answer.scores[0] < -1:
        return []
    segments, current, start = [], [], 0.0
    def close(end: float) -> None:
        nonlocal current, start
        words = tokenizer.decode(current).strip()
        if words:
            segments.append({"start": min(start, max(0.0, seconds - 0.1)), "end": min(seconds, max(end, start + 0.1)), "text": words})
        current, start = [], end
    for token in answer.sequences_ids[0]:
        if token < tokenizer.timestamp_begin:
            current.append(token)
        elif current:
            close((token - tokenizer.timestamp_begin) * 0.02)
        else:
            start = (token - tokenizer.timestamp_begin) * 0.02
    close(seconds)
    return segments


def transcribe(model: Any, audio, languages: list[str], familiar: list[str], heard: dict[str, float], beam_size: int, check: Callable[[], None]) -> dict[str, Any]:
    stretches = speech(audio)
    seconds = [(end - start) / RATE for start, end in stretches]
    if len(languages) == 1:
        found, spoken = [], [languages[0]] * len(stretches)
    else:
        found = probabilities(model, audio, stretches)
        spoken = decide(found, seconds, languages, familiar, heard)
    check()
    runs: list[tuple[str, int, int]] = []
    for (start, end), language in zip(stretches, spoken):
        if runs and runs[-1][0] == language and end - runs[-1][1] <= DECODE_SECONDS * RATE:
            runs[-1] = (language, runs[-1][1], end)
        else:
            runs.append((language, start, end))
    segments = []
    for language, start, end in runs:
        check()
        for segment in decode(model, audio[start:end], language, beam_size):
            segments.append({**segment, "start": start / RATE + segment["start"], "end": start / RATE + segment["end"], "language": language})
    evidence: dict[str, float] = {}
    for item, length in zip(found, seconds):
        for language, probability in item.items():
            if probability > 0.01:
                evidence[language] = round(evidence.get(language, 0) + probability * length, 3)
    share: dict[str, float] = {}
    for language, length in zip(spoken, seconds):
        share[language] = share.get(language, 0) + length
    return {"text": " ".join(segment["text"] for segment in segments), "language": max(share, key=share.get) if share else "auto",
            "duration": len(audio) / RATE, "segments": segments, "heard": evidence}
