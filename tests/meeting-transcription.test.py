"""Meeting ASR decides the language of every stretch and never enters dictation cleanup."""
import math
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import meeting_speech
import onnx_stt
import worker
from meeting_speech import decide

os.environ["LOCALFLOW_WHISPER_LANGUAGE"] = "sr"
asked, events = [], []
real_meeting = worker.transcribe_meeting
worker.transcribe_audio = lambda *_args: (_ for _ in ()).throw(AssertionError("Meeting used the dictation path"))
worker.transcribe_meeting = lambda request, path, options: asked.append((request, path, options["languages"])) or {
    "text": "日本語 العربية", "language": "ja", "duration": 1, "heard": {"ja": 1},
    "segments": [{"start": 0, "end": 1, "text": "日本語 العربية", "language": "ja"}],
}
worker.polish_transcript = lambda *_args: (_ for _ in ()).throw(AssertionError("Meeting reached dictation cleanup"))
worker.emit = events.append
worker.handle_transcribe({"id": "meeting", "params": {"path": "fixture.wav", "options": {"transcriptOnly": True, "languages": ["ja"]}}})
assert asked == [("meeting", "fixture.wav", ["ja"])]
assert events[-1]["data"]["rawText"] == "日本語 العربية"
assert events[-1]["data"]["polishedText"] == "" and events[-1]["data"]["heard"] == {"ja": 1}
assert worker.configured_language() == "sr", "A meeting must not change the user's dictation language"

# What Whisper typically says about 8 s of speech (measured on FLEURS).
SERBIAN = {"hr": 0.55, "sr": 0.25, "bs": 0.14, "en": 0.02}
CROATIAN = {"hr": 0.90, "sr": 0.012, "bs": 0.06}
ENGLISH = {"en": 0.98, "de": 0.01}
GERMAN = {"de": 0.99}
MUMBLE = {"en": 0.35, "hr": 0.25, "nn": 0.2, "sr": 0.05}
def spoken(found, seconds=8.0, languages=(), familiar=(), heard=None):
    return decide(found, [seconds] * len(found) if isinstance(seconds, float) else seconds, list(languages), list(familiar), heard or {})

assert spoken([SERBIAN, ENGLISH, SERBIAN, SERBIAN]) == ["sr", "en", "sr", "sr"], "Serbian is Serbian without any help, and a change of language is followed"
assert spoken([CROATIAN, ENGLISH, CROATIAN]) == ["hr", "en", "hr"], "Croatian stays Croatian"
assert spoken([CROATIAN], languages=["sr", "en"]) == ["sr"], "Of the chosen languages, the closest relative counts"
assert spoken([CROATIAN], familiar=["en", "sr"]) == ["sr"], "The user's own languages settle what sound cannot"
assert spoken([{"hr": 0.85, "en": 0.07, "sr": 0.03}], languages=["sr", "en"]) == ["sr"]
assert spoken([GERMAN, ENGLISH], familiar=["en", "sr"], heard={"sr": 300.0}) == ["de", "en"], "A clear new language is accepted late in a meeting"
assert spoken([MUMBLE], 0.6, heard={"sr": 100.0, "hr": 150.0}) == ["sr"], "A short sound follows the meeting"
assert spoken([SERBIAN, {"it": 0.6, "hr": 0.1, "en": 0.05}, SERBIAN], [8.0, 1.4, 8.0], heard={"sr": 40.0, "en": 20.0}) == ["sr"] * 3, "One unclear moment does not bring a new language"
assert spoken([SERBIAN, MUMBLE, SERBIAN], [8.0, 0.7, 8.0]) == ["sr", "sr", "sr"]
assert spoken([{"ru": 0.98, "uk": 0.01}, {"en": 0.99}], 0.6, familiar=["en", "sr"], heard={"sr": 20.0}) == ["sr", "en"], "A lone word belongs to the language of its family that is spoken here"
assert spoken([{"ru": 0.98, "uk": 0.01}], 0.6, languages=["sr", "en"]) == ["sr"]
assert spoken([{"ru": 0.99}] * 2, heard={"sr": 100.0}) == ["ru", "ru"], "A real change to a related language is still followed"
assert spoken([GERMAN], languages=["sr"]) == ["sr"] and spoken([]) == []

# A stretch that is not clearly one language is looked at in parts.
looked = []
def look(model, audio, parts):
    looked.append(parts)
    return [{"en": 0.5, "hr": 0.45}, CROATIAN] if len(looked) == 1 else [SERBIAN, ENGLISH, ENGLISH]
original_look, meeting_speech.probabilities = meeting_speech.probabilities, look
noise = np.random.default_rng(1).normal(0, 0.1, 160000).astype(np.float32)
parts, found = meeting_speech.detect(None, noise, [(0, 80000), (90000, 150000)])
assert len(parts) == 4 and parts[0][0] == 0 and parts[2][1] == 80000 and all(a[1] == b[0] for a, b in zip(parts[:2], parts[1:3])) and parts[3] == (90000, 150000)
assert decide(found, [1.7, 1.7, 1.7, 4.0], [], ["en", "sr"], {}) == ["sr", "en", "en", "sr"]
meeting_speech.probabilities = original_look

# Every run of one language is decoded once, in that language, at its own time.
class FakeWhisper:
    pass
stretches = [(0, 16000), (20000, 60000), (70000, 120000)]
decoded = []
found = iter([SERBIAN, ENGLISH, ENGLISH])
original = (meeting_speech.speech, meeting_speech.probabilities, meeting_speech.decode)
meeting_speech.speech = lambda audio: stretches
meeting_speech.probabilities = lambda model, audio, parts: list(found)
meeting_speech.decode = lambda model, audio, language, beam: decoded.append((language, len(audio))) or [{"start": 0.0, "end": 0.5, "text": f"{language} text"}]
result = meeting_speech.transcribe(FakeWhisper(), np.zeros(160000, np.float32), [], [], {}, 1, lambda: None)
assert decoded == [("sr", 16000), ("en", 100000)], decoded
assert [(item["language"], item["start"]) for item in result["segments"]] == [("sr", 0.0), ("en", 1.25)]
assert result["language"] == "en" and result["heard"]["hr"] == round(0.55, 3)
decoded.clear()
meeting_speech.probabilities = lambda *_args: (_ for _ in ()).throw(AssertionError("One chosen language needs no detection"))
assert {item["language"] for item in meeting_speech.transcribe(FakeWhisper(), np.zeros(160000, np.float32), ["sr"], [], {}, 1, lambda: None)["segments"]} == {"sr"}
meeting_speech.speech = lambda audio: []
assert meeting_speech.transcribe(FakeWhisper(), np.zeros(16000, np.float32), ["sr"], [], {}, 1, lambda: None)["segments"] == [], "Silence is never decoded"
meeting_speech.speech, meeting_speech.probabilities, meeting_speech.decode = original

# Canary: surest in the spoken language, and Serbian goes through its Croatian code.
class Canary:
    def with_timestamps(self):
        return self
    def recognize(self, _audio, sample_rate, language, target_language, pnc):
        assert language == target_language, "A meeting is never translated by the recognizer"
        codes.append(language)
        return SimpleNamespace(text=f"{language} text", logprobs=[-0.03 if language == spoken_code else -0.2] * 5)
path = Path("chunk.wav")
onnx_stt.decode_audio = lambda _path: (np.zeros(64_000, np.float32), 4.0)
meeting_speech.speech = lambda audio: [(0, 32_000)]
codes, spoken_code = [], "hr"
result = onnx_stt.transcribe_meeting(Canary(), "nemo-canary-1b-v2", path, ["sr", "en"], [], {}, lambda: None)
assert codes == ["hr", "en"] and result["segments"][0]["language"] == "sr" and result["segments"][0]["text"] == "hr text"
codes = []
result = onnx_stt.transcribe_meeting(Canary(), "nemo-canary-1b-v2", path, [], ["en", "sr"], {"sr": 100.0}, lambda: None)
assert sorted(codes) == ["en", "hr"] and result["language"] == "sr", "auto is not English"
codes, spoken_code = [], "de"
result = onnx_stt.transcribe_meeting(Canary(), "nemo-canary-1b-v2", path, [], ["en", "sr"], {}, lambda: None)
assert result["segments"][0]["text"] == "de text" and len(codes) == len(onnx_stt.CANARY_LANGUAGES), "Other languages are tried when the usual ones do not fit"
parakeet = SimpleNamespace(recognize=lambda audio, sample_rate: " Zdravo ")
result = onnx_stt.transcribe_meeting(parakeet, "nemo-parakeet-tdt-0.6b-v3", path, [], [], {}, lambda: None)
assert result["segments"] == [{"start": 0.0, "end": 2.0, "text": "Zdravo", "language": "auto"}]
onnx_stt.is_onnx_stt_model = worker.is_onnx_stt_model = lambda _model: True
worker.load_onnx_model, os.environ["LOCALFLOW_WHISPER_MODEL"] = lambda *_args: parakeet, "nemo-parakeet-tdt-0.6b-v3"
for written, familiar, expected in (("Онда смо се договорили.", ["en", "sr"], "Onda smo se dogovorili."), ("Мы договорились.", ["en", "sr"], "Мы договорились."), ("Онда смо се договорили.", ["en"], "Онда смо се договорили.")):
    parakeet.recognize = lambda audio, sample_rate: written
    assert real_meeting("latin", __file__, {"familiar": familiar})["text"] == expected
# An uploaded recording is read in parts that end at a pause; the worker reports the length of the whole file.
RATE = meeting_speech.RATE
long = np.zeros(1_000 * RATE, np.float32)
part, whole = meeting_speech.window(long, 0, 600, find=lambda audio: [(0, 590 * RATE), (601 * RATE, 605 * RATE), (607 * RATE, 619 * RATE)])
assert whole == 1_000 and len(part) == 606 * RATE, "The part ends in the middle of the first pause after 10 minutes"
part, _ = meeting_speech.window(long, 0, 600, find=lambda audio: [(0, 619 * RATE)])
assert len(part) == 619.5 * RATE, "Speech until the end of the slack ends in the silence after it"
part, _ = meeting_speech.window(long, 0, 600, find=lambda audio: [])
assert len(part) == 600 * RATE, "Silence is cut where planned"
part, whole = meeting_speech.window(long, 900, 600, find=lambda audio: (_ for _ in ()).throw(AssertionError("The last part needs no pause")))
assert len(part) == 100 * RATE and whole == 1_000
windows = []
original_window = meeting_speech.window
meeting_speech.window = lambda audio, start, *rest: windows.append(start) or (audio[:RATE], 1_000.0)
parakeet.recognize = lambda audio, sample_rate: "Part"
meeting_speech.speech = lambda audio: [(0, RATE // 2)]
result = real_meeting("upload", __file__, {"window": {"start": 600}})
assert windows == [600.0] and result["fileDuration"] == 1_000.0 and result["duration"] == 1.0
assert "fileDuration" not in real_meeting("chunk", __file__, {})
meeting_speech.window = original_window
meeting_speech.speech = original[0]
assert math.isclose(sum(SERBIAN.values()), 0.96)
print("MEETING_ASR_OK: language per stretch, related languages, chosen and usual languages, one decode per run, silence, Canary and Parakeet, no cleanup, uploaded files in parts that end at pauses")
