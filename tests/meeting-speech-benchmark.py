"""Repeatable check of meeting speech recognition: language, words, invented text and speed.

It builds meetings with known text from public FLEURS recordings and synthetic voices, cuts them
the way the recorder does and sends every chunk through backend/worker.py like the host does.
Audio stays in --data, outside the repository.

  python tests/meeting-speech-benchmark.py prepare --data DIR [--edge-tts PATH]
  python tests/meeting-speech-benchmark.py run --data DIR [--only switch] [--cut pause] [--languages sr,en] [--familiar sr,en]
                                               [--backend DIR] [--device mps] [--model NAME] [--show]
--backend points at another copy of backend/, for example the released one, to compare with it.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import unicodedata
import urllib.request
import wave
from pathlib import Path
from time import perf_counter

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RATE = 16_000
FLEURS = "https://huggingface.co/datasets/google/fleurs/resolve/main/data"
LOCALES = {"sr": "sr_rs", "en": "en_us", "hr": "hr_hr", "de": "de_de"}

# Made-up sentences: (language, voice, text). A list is one sentence whose parts follow without a pause.
SOPHIE, NICHOLAS, GUY, JENNY = "sr-RS-SophieNeural", "sr-RS-NicholasNeural", "en-US-GuyNeural", "en-US-JennyNeural"
TERMS = [
    [("sr", SOPHIE, "Dobar dan svima, hajde da prvo prođemo kroz status projekta pa ćemo onda o rokovima.")],
    [("sr", NICHOLAS, "Juče sam završio deployment na staging i pokrenuo sve testove, ali pipeline je pao na poslednjem koraku.")],
    [("sr", SOPHIE, "Da li je problem u konfiguraciji ili u samom kodu, jer meni je lokalno sve radilo bez greške?")],
    [("sr", NICHOLAS, "Mislim da je u konfiguraciji, feature flag nije uključen, pa ću otvoriti pull request danas posle ručka.")],
    [("sr", SOPHIE, "Važi, pošalji mi link na Slack kad bude gotovo, pa ću uraditi code review pre kraja dana.")],
    [("sr", NICHOLAS, "Klijent je rekao"), ("en", GUY, "we need the new version by the end of the month")],
    [("sr", SOPHIE, "To je veoma kratak rok, moramo da smanjimo obim posla ili da dovedemo još jednog čoveka u tim.")],
    [("en", GUY, "Sorry for joining late, can somebody give me a short summary of what we decided so far?")],
    [("en", JENNY, "Sure, we found a problem in the configuration, and we are discussing the deadline with the client.")],
    [("sr", NICHOLAS, "Predlažem da u ponedeljak imamo kratak sastanak sa klijentom i da mu objasnimo šta je realno.")],
    [("sr", SOPHIE, "Slažem se, ja ću pripremiti prezentaciju i poslati je svima u petak uveče.")],
    [("en", GUY, "That sounds good to me."), ("sr", NICHOLAS, "Onda smo se dogovorili, hvala svima i prijatan dan.")],
]
SHORT = [("sr", SOPHIE, "Da."), ("sr", NICHOLAS, "Dobro, važi."), ("en", GUY, "Okay."), ("sr", SOPHIE, "Naravno."),
         ("sr", NICHOLAS, "Može, nema problema."), ("sr", SOPHIE, "Ne znam."), ("en", JENNY, "Yes, exactly."),
         ("sr", NICHOLAS, "Tako je."), ("sr", SOPHIE, "Hvala."), ("en", GUY, "Thank you."), ("sr", NICHOLAS, "Vidimo se sutra.")]


# The Serbian voices only pronounce Cyrillic properly, and English terms the way Serbian speakers say them.
SPOKEN = {"deployment": "деплојмент", "staging": "стејџинг", "pipeline": "пајплајн", "feature flag": "фичр флег", "pull request": "пул риквест", "Slack": "слек", "code review": "код ривју"}
LETTERS = {"lj": "љ", "nj": "њ", "dž": "џ", **dict(zip("abvgdđežzijklmnoprstćufhcčš", "абвгдђежзијклмнопрстћуфхцчш"))}


def pronounced(language: str, text: str) -> str:
    if language != "sr":
        return text
    for term, sound in SPOKEN.items():
        text = text.replace(term, sound)
    for latin, cyrillic in LETTERS.items():
        text = text.replace(latin, cyrillic).replace(latin.capitalize(), cyrillic.upper())
    return text


def read_audio(path: Path) -> np.ndarray:
    from faster_whisper import decode_audio
    return decode_audio(str(path), sampling_rate=RATE)


def level(audio: np.ndarray, rms: float = 0.06) -> np.ndarray:
    """Recordings differ by 20 dB; a call evens them out."""
    loud = audio[np.abs(audio) > 0.1 * np.abs(audio).max()]
    return np.clip(audio * (rms / max(1e-5, float(np.sqrt(np.mean(loud ** 2))))), -0.95, 0.95)


def trim(audio: np.ndarray) -> np.ndarray:
    loud = np.flatnonzero(np.abs(audio) > 0.03 * np.abs(audio).max())
    return audio[max(0, loud[0] - 1600):loud[-1] + 1600]


def prepare(args) -> None:
    data = Path(args.data)
    for language, locale in LOCALES.items():
        folder = data / "fleurs" / language
        if (folder / "dev").is_dir():
            continue
        folder.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(f"{FLEURS}/{locale}/dev.tsv", folder / "dev.tsv")
        archive, _ = urllib.request.urlretrieve(f"{FLEURS}/{locale}/audio/dev.tar.gz")
        with tarfile.open(archive) as bundle:
            bundle.extractall(folder, filter="data")
        os.unlink(archive)
    voices = data / "voices"
    voices.mkdir(exist_ok=True)
    jobs = []
    for language, voice, text in [part for sentence in TERMS for part in sentence] + SHORT:
        text = pronounced(language, text)
        target = voice_file(data, voice, text)
        if not target.exists():
            jobs.append((target, subprocess.Popen([args.edge_tts, "--voice", voice, "--text", text, "--write-media", str(target)], stderr=subprocess.DEVNULL)))
    for target, job in jobs:
        if job.wait():
            target.unlink(missing_ok=True)
            raise SystemExit(f"Speech synthesis failed for {target.name}")
    print("ready", data)


def voice_file(data: Path, voice: str, text: str) -> Path:
    import hashlib
    return data / "voices" / f"{voice}-{hashlib.sha1(text.encode()).hexdigest()[:10]}.mp3"


def fleurs(data: Path, language: str, count: int, skip: int = 0) -> list[tuple[str, str, np.ndarray]]:
    """Different sentences without digits, alternating between a man and a woman where possible."""
    rows, seen = {"MALE": [], "FEMALE": []}, set()
    for line in (data / "fleurs" / language / "dev.tsv").read_text(encoding="utf-8").splitlines():
        number, name, raw, text, *_, gender = line.split("\t")
        if number in seen or re.search(r"\d", raw) or not 40 < len(raw) < 170 or not (data / "fleurs" / language / "dev" / name).exists():
            continue
        seen.add(number)
        rows.setdefault(gender, []).append((name, raw))
    mixed = [row for pair in zip(rows["MALE"], rows["FEMALE"]) for row in pair] or rows["MALE"] + rows["FEMALE"]
    return [(language, raw, level(trim(read_audio(data / "fleurs" / language / "dev" / name)))) for name, raw in mixed[skip:skip + count]]


class Track:
    """One recorded channel with the time, language and words of everything said on it."""
    def __init__(self, noise: float = 0.0008):
        self.parts, self.truth, self.length = [], [], 0
        self.random, self.noise = np.random.default_rng(7), noise

    def pause(self, seconds: float):
        self.parts.append(np.zeros(int(seconds * RATE), np.float32)); self.length += len(self.parts[-1]); return self

    def say(self, language: str, text: str, audio: np.ndarray):
        self.truth.append({"start": self.length / RATE, "end": (self.length + len(audio)) / RATE, "language": language, "text": text})
        self.parts.append(audio); self.length += len(audio); return self

    def audio(self) -> np.ndarray:
        track = np.concatenate(self.parts)
        return track + self.random.normal(0, self.noise, len(track)).astype(np.float32)


def meeting(data: Path, name: str) -> dict[str, Track]:
    track, gaps = Track(), np.random.default_rng(3)
    gap = lambda: float(gaps.uniform(0.35, 1.1))
    voice = lambda language, speaker, text: level(trim(read_audio(voice_file(data, speaker, pronounced(language, text)))))
    if name == "long":
        for item in fleurs(data, "sr", 10) + fleurs(data, "en", 7) + fleurs(data, "sr", 5, 10):
            track.say(*item).pause(gap())
    elif name == "switch":
        sr, en = fleurs(data, "sr", 12, 15), fleurs(data, "en", 8, 7)
        for count, source in [(1, sr), (1, en), (2, sr), (1, en), (1, sr), (2, en), (1, sr), (1, en), (2, sr), (1, en), (1, sr), (1, en), (2, sr), (1, en), (2, sr)]:
            for _ in range(count):
                track.say(*source.pop(0)).pause(gap())
    elif name == "terms":
        for sentence in TERMS:
            for language, speaker, text in sentence:
                track.say(language, text, voice(language, speaker, text)).pause(0.05)
            track.pause(gap())
    elif name == "short":
        # A meeting that began in Serbian, then only answers between long pauses.
        for item in fleurs(data, "sr", 2, 27):
            track.say(*item).pause(gap())
        for index, (language, speaker, text) in enumerate(SHORT):
            track.pause(2 + index % 4 * 2).say(language, text, voice(language, speaker, text))
        track.pause(3)
    elif name == "quiet":
        # Silence, room noise, a fan and typing: nothing was said.
        track.noise = 0.0002
        track.pause(20)
        track.parts.append(track.random.normal(0, 0.004, 20 * RATE).astype(np.float32))
        hum = 0.01 * np.sin(2 * np.pi * 100 * np.arange(20 * RATE) / RATE).astype(np.float32)
        for at in track.random.integers(0, 19 * RATE, 40):
            hum[at:at + 480] += (track.random.normal(0, 0.08, 480) * np.exp(-np.arange(480) / 90)).astype(np.float32)
        track.parts.append(hum); track.length += 40 * RATE
    elif name == "echo":
        # The microphone hears the call quietly from the speakers, and the person answers now and then.
        call, own, room = Track(), Track(), fleurs(data, "en", 4, 15) + fleurs(data, "sr", 4, 29)
        answers = fleurs(data, "sr", 4, 33)
        for index, item in enumerate(room):
            start = call.length
            call.say(*item)
            own.pause((call.length - start) / RATE)
            if index % 2:
                call.pause(0.5); own.pause(0.5)
                before = own.length
                own.say(*answers.pop(0)); call.pause((own.length - before) / RATE)
            call.pause(0.6); own.pause(0.6)
        remote, microphone = call.audio(), own.audio()
        delay = int(0.06 * RATE)
        microphone[delay:] += 0.12 * remote[:-delay]
        call.audio, own.audio = lambda: remote, lambda: microphone
        return {"remote": call, "microphone": own}
    elif name in LOCALES:
        for item in fleurs(data, name, 9):
            track.say(*item).pause(gap())
    elif name == "de-en":
        de, en = fleurs(data, "de", 6, 9), fleurs(data, "en", 5, 19)
        for source in [de, en, de, de, en, de, en, en, de, en, de]:
            track.say(*source.pop(0)).pause(gap())
    else:
        raise SystemExit(f"Unknown meeting {name}")
    return {"remote": track}


SCENARIOS = ["long", "switch", "terms", "short", "quiet", "echo", "hr", "de-en"]


def cuts(audio: np.ndarray, how: str) -> list[tuple[int, int]]:
    """fixed: every 15 s, as recorded until 0.3.23. pause: the rule of src-tauri/src/meeting_wav.rs."""
    if how == "fixed":
        return [(at, min(len(audio), at + 15 * RATE)) for at in range(0, len(audio), 15 * RATE)]
    window = RATE // 50
    loudness = np.sqrt(np.mean(audio[:len(audio) // window * window].reshape(-1, window) ** 2, axis=1))
    result, start, loudest, quiet = [], 0, 0.0, 0
    for index, value in enumerate(loudness):
        loudest = max(loudest * 0.995, float(value))
        quiet = quiet + 1 if value < max(loudest * 0.08, 0.002) else 0
        at = (index + 1) * window
        if quiet >= 15 and at - start >= 12 * RATE or at - start >= 28 * RATE:
            result.append((start, at)); start, loudest, quiet = at, 0.0, 0
    return result + ([(start, len(audio))] if len(audio) > start else [])


CYRILLIC = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџш", ["a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l", "lj", "m", "n", "nj", "o", "p", "r", "s", "t", "ć", "u", "f", "h", "c", "č", "dž", "š"]))


def words(text: str) -> list[str]:
    text = "".join(CYRILLIC.get(letter, letter) for letter in unicodedata.normalize("NFC", text).lower())
    return re.sub(r"[^\w]+", " ", text.replace("'", "").replace("’", "")).split()


def errors(reference: list[str], result: list[str]) -> int:
    row = list(range(len(result) + 1))
    for index, expected in enumerate(reference, 1):
        previous, row[0] = row[0], index
        for column, actual in enumerate(result, 1):
            previous, row[column] = row[column], min(row[column] + 1, row[column - 1] + 1, previous + (expected != actual))
    return row[-1]


def overlap(a: dict, b: dict) -> float:
    return max(0.0, min(a["end"], b["end"]) - max(a["start"], b["start"]))


class Worker:
    def __init__(self, args):
        script = Path(args.backend).resolve() / "worker.py"
        environment = {**os.environ, "LOCALFLOW_WHISPER_LANGUAGE": "auto", "LOCALFLOW_WHISPER_MODEL": args.model, "LOCALFLOW_WHISPER_DEVICE": args.device, "PYTHONIOENCODING": "utf-8"}
        if args.models:
            environment["LOCALFLOW_WHISPER_DOWNLOAD_ROOT"] = args.models
        self.process = subprocess.Popen([sys.executable, str(script)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=None if args.show else subprocess.DEVNULL, text=True, encoding="utf-8", env=environment)
        self.call("warmup", {})

    def call(self, action: str, params: dict) -> dict:
        self.process.stdin.write(json.dumps({"id": "benchmark", "action": action, "params": params}) + "\n"); self.process.stdin.flush()
        for line in self.process.stdout:
            packet = json.loads(line)
            if packet.get("type") == "result":
                if not packet["ok"]:
                    raise RuntimeError(packet["trace"])
                return packet["data"]
        raise RuntimeError("The worker stopped.")

    def close(self):
        self.process.stdin.close(); self.process.wait(20)


def run(args) -> None:
    data, worker = Path(args.data), None if args.rescore else Worker(args)
    report = []
    try:
        for name in args.only.split(",") if args.only else SCENARIOS:
            tracks = meeting(data, name)
            for cut in args.cut.split(","):
                result, seconds, spent = {source: [] for source in tracks}, 0.0, 0.0
                if args.rescore:
                    saved = json.loads((Path(args.rescore) / f"{name}.json").read_text(encoding="utf-8"))
                    report += [measure(name, item["cut"], tracks, item["segments"], item["seconds"], item["seconds"] / item["speed"]) for item in saved if item["cut"] == cut]
                    continue
                chunks = sorted((start, end, source) for source, track in tracks.items() for start, end in cuts(track.audio(), cut))
                heard: dict[str, float] = {}
                for start, end, source in chunks:
                    samples = tracks[source].audio()[start:end]
                    with tempfile.TemporaryDirectory() as folder:
                        path = Path(folder) / "chunk.wav"
                        with wave.open(str(path), "wb") as output:
                            output.setnchannels(1); output.setsampwidth(2); output.setframerate(RATE)
                            output.writeframes((samples * 32767).astype("<i2").tobytes())
                        options = {"transcriptOnly": True, "language": "auto", "cleanupLevel": "none", "languages": [code for code in args.languages.split(",") if code], "familiar": [code for code in args.familiar.split(",") if code], "heard": heard}
                        before = perf_counter()
                        answer = worker.call("transcribe", {"path": str(path), "options": options})
                        spent += perf_counter() - before; seconds += (end - start) / RATE
                    for language, share in (answer.get("heard") or {}).items():
                        heard[language] = heard.get(language, 0) + share
                    for segment in answer["segments"]:
                        result[source].append({"start": start / RATE + segment["start"], "end": start / RATE + segment["end"], "text": segment["text"], "language": segment.get("language") or answer["language"]})
                report.append(measure(name, cut, tracks, result, seconds, spent))
                if args.show:
                    for source, segments in result.items():
                        for segment in segments:
                            print(f"    {source[:3]} {segment['start']:6.1f} {segment['end']:6.1f} {segment['language']} {segment['text']}")
                    print("    heard", {key: round(value, 1) for key, value in heard.items()}, flush=True)
    finally:
        if worker:
            worker.close()
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1), encoding="utf-8")


def measure(name, cut, tracks, result, seconds, spent) -> dict:
    covered = right = wrong = total = invented = 0.0
    for source, track in tracks.items():
        for truth in track.truth:
            for segment in result[source]:
                covered += overlap(truth, segment)
                right += overlap(truth, segment) if segment["language"] == truth["language"] else 0
        reference = [word for truth in track.truth for word in words(truth["text"])]
        # Text where nobody spoke is invented; on the microphone the echo of the call counts as well.
        silent = [segment for segment in result[source] if not any(overlap(truth, segment) for truth in track.truth)]
        invented += sum(len(words(segment["text"])) for segment in silent)
        if reference:
            wrong += errors(reference, [word for segment in result[source] if segment not in silent for word in words(segment["text"])]); total += len(reference)
    row = {"meeting": name, "cut": cut, "language": round(100 * right / covered) if covered else None, "wer": round(100 * wrong / total, 1) if total else None, "invented": int(invented), "speed": round(seconds / spent, 2), "seconds": round(seconds), "segments": result}
    print(f"{name:8} {cut:6} right language {row['language']}%  WER {row['wer']}%  invented words {row['invented']}  {row['speed']}x of {row['seconds']} s", flush=True)
    return row


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("prepare", "run"):
        command = commands.add_parser(name)
        command.add_argument("--data", required=True)
        if name == "prepare":
            command.add_argument("--edge-tts", default="edge-tts")
        else:
            command.add_argument("--only", default=""); command.add_argument("--cut", default="fixed,pause"); command.add_argument("--languages", default=""); command.add_argument("--familiar", default="")
            command.add_argument("--backend", default=str(ROOT / "backend")); command.add_argument("--device", default="auto"); command.add_argument("--model", default="large-v3")
            command.add_argument("--models", default=""); command.add_argument("--json", default=""); command.add_argument("--rescore", default="", help="a folder with one --json file per meeting, measured again without recognition"); command.add_argument("--show", action="store_true")
    arguments = parser.parse_args()
    {"prepare": prepare, "run": run}[arguments.command](arguments)
