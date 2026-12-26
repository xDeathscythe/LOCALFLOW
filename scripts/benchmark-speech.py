"""Offline worker benchmark. Use a scratch LOCALFLOW_USER_DATA and already downloaded models."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import worker

SAMPLES = {
    "en": ("Samantha", [
        "Tomorrow morning we will take the train to the city.",
        "Please bring the blue notebook and a bottle of water.",
        "After lunch we can visit the museum by the river.",
        "The new library is open every day except Monday.",
        "My sister bought some bread and milk at the market.",
        "We should meet at the station before nine o'clock.",
        "I left the yellow umbrella in the small kitchen.",
        "The children are drawing pictures of the mountains.",
        "Our neighbors planted three trees in the garden.",
        "We have enough time for another cup of coffee.",
        "The last bus leaves at seven in the evening.",
        "Please call me when you get home from work.",
    ]),
    "hr": ("Lana", [
        "Sutra ujutro putujemo vlakom do glavnog grada.",
        "Molim te ponesi plavu bilježnicu i bocu vode.",
        "Nakon ručka možemo posjetiti muzej uz rijeku.",
        "Nova knjižnica radi svaki dan osim ponedjeljka.",
        "Moja sestra kupila je kruh i mlijeko na tržnici.",
        "Nađimo se na stanici prije devet sati.",
        "Ostavio sam žuti kišobran u maloj kuhinji.",
        "Djeca crtaju slike visokih planina.",
        "Naši susjedi posadili su tri stabla u vrtu.",
        "Imamo dovoljno vremena za još jednu šalicu kave.",
        "Zadnji autobus polazi u sedam sati navečer.",
        "Nazovi me kad dođeš kući s posla.",
    ]),
}


def synthesize(folder, language, seconds):
    voice, sentences = SAMPLES[language]
    reference = " ".join(sentences[:seconds // 5])
    path = folder / f"{language}{seconds}.wav"
    if not path.exists():
        source = folder / "voice.wav"
        subprocess.run(["say", "-v", voice, "-o", str(source),
                        "--data-format=LEI16@16000", reference], check=True)
        with wave.open(str(source)) as audio:
            tempo = audio.getnframes() / audio.getframerate() / seconds
        subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(source),
                        "-af", f"atempo={tempo:.6f}", str(path)], check=True)
    with wave.open(str(path)) as audio:
        duration = audio.getnframes() / audio.getframerate()
    return path, reference, round(duration, 2)


def word_errors(reference, text):
    """Word edits ignoring punctuation and case. Keep accents and number formatting."""
    words = re.findall(r"\w+", reference.lower())
    row = list(range(len(words) + 1))
    for token in re.findall(r"\w+", text.lower()):
        previous, row = row, [row[0] + 1]
        for i, expected in enumerate(words):
            row.append(min(row[-1] + 1, previous[i+1] + 1, previous[i] + (token != expected)))
    return row[-1], len(words)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", default="large-v3", nargs="?")
    parser.add_argument("--language", default="auto")
    parser.add_argument("--seconds", type=int, choices=(5, 10, 15, 60), nargs="+",
                        default=(10, 5, 15, 60))
    parser.add_argument("--clips", type=Path, help="Keep generated files here for identical replay")
    args = parser.parse_args()
    if sys.platform != "darwin" and (not args.clips or any(
            not (args.clips / f"{lang}{seconds}.wav").exists()
            for seconds in args.seconds for lang in SAMPLES)):
        parser.error("Supply --clips with the WAVs generated on macOS.")
    os.environ["LOCALFLOW_WHISPER_MODEL"] = args.model
    runtime = {}

    def progress(message):
        runtime.update(message.get("speechRuntime", {}))

    worker.emit = progress
    with tempfile.TemporaryDirectory() as folder:
        folder = args.clips or Path(folder)
        folder.mkdir(exist_ok=True)
        clips = [(lang, *synthesize(folder, lang, seconds))
                 for seconds in args.seconds for lang in SAMPLES]
        start = time.perf_counter()
        worker.warmup_model("bench")
        load = time.perf_counter() - start
        print(json.dumps(dict(model=args.model, runtime=runtime, load=round(load, 3))), flush=True)
        for lang, path, reference, duration in clips:
            start = time.perf_counter()
            language = args.language
            if args.model == "nemo-canary-1b-v2" and language == "auto":
                language = "sr" if lang == "hr" else "en"
            result = worker.transcribe_audio("bench", str(path), language)
            elapsed = time.perf_counter() - start
            edits, words = word_errors(reference, result["text"])
            print(json.dumps(dict(clip=path.stem, seconds=duration, warm=round(elapsed, 3),
                                  segments=len(result["segments"]), language=result["language"],
                                  edits=edits, words=words, reference=reference, text=result["text"]),
                             ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
