"""macOS only. Synthetic speech written straight to WAV, never played. No reference times enter the worker."""
from pathlib import Path
import itertools
import json
import subprocess
import sys
import tempfile
import time
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from meeting_speakers import RATE, audio_blocks

voices = ["Moira", "Rishi", "Tessa"] if "--alternate" in sys.argv else ["Samantha", "Daniel", "Karen"]
script = [
    "Please send a copy of the new schedule to the team this morning.",
    "I have already sent the first version to our project manager.",
    "Can someone review the second page of the design before lunch?",
    "The dates are correct but the last two figures will have to change.",
    "Let's leave a little more time at the end for questions.",
    "That sounds good. Would Tuesday afternoon work for you?",
    "I have another appointment then. How about Wednesday instead?",
    "I can book the meeting room next to the library.",
    "The remote team needs a link to the video call as well.",
    "Thanks for reminding me. I'll include it in the invitation.",
    "Yes.",
    "That's fine.",
    "If we finish early we can look at the new test results.",
    "Good idea. The numbers are much better than they were last week.",
    "Please bring the report and we'll take it from there.",
]
with tempfile.TemporaryDirectory() as temp:
    audio, truth = [], []
    for i, sentence in enumerate(script):
        source = Path(temp) / f"{i}.wav"
        who = i % len(voices)
        subprocess.run(["say", "-v", voices[who], "-o", str(source), "--data-format=LEI16@16000", sentence], check=True)
        samples = np.concatenate(list(audio_blocks(str(source))))
        voiced = np.flatnonzero(abs(samples) > 0.01)
        samples = samples[voiced[0]:voiced[-1] + 1]
        audio.extend([samples, np.zeros(6400)])
        truth.extend([np.full(len(samples), who + 1), np.zeros(6400)])
    path = Path(temp) / "meeting.wav"
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", ""))
        out.writeframes((np.concatenate(audio) * 32767).astype("<i2").tobytes())
    start = time.perf_counter()
    turns = json.loads(subprocess.check_output([sys.executable, str(ROOT / "backend/meeting_speakers.py")],
                       input=json.dumps([{"path": str(path), "startMs": 0}]).encode()))
    elapsed = time.perf_counter() - start
    reference = np.concatenate(truth)[::16]
    found = np.zeros_like(reference)
    for begin, end, speaker in turns:
        found[begin:end] = speaker or 0
    # One-to-one optimal mapping. Every millisecond counts, including silence, no boundary allowance.
    ids = sorted(set(found) - {0})
    matched = max(sum(np.sum((reference == who) & (found == number)) for who, number in enumerate(order, 1))
                  for order in itertools.permutations(ids + [-1] * max(0, len(voices) - len(ids)), len(voices)))
    speech = np.count_nonzero(reference)
    miss = np.sum((reference != 0) & (found == 0))
    extra = np.sum((reference == 0) & (found != 0))
    confused = speech - miss - matched
    print(voices, turns)
    print(f"{len(reference)/1000:.3f}s audio, {speech/1000:.3f}s speech, {len(ids)} speakers, {elapsed:.3f}s cold, {60000*elapsed/len(reference):.2f}s/min")
    print(f"Miss {miss/speech:.2%}, false alarm {extra/speech:.2%}, confusion {confused/speech:.2%}, DER {(extra+miss+confused)/speech:.2%}")
