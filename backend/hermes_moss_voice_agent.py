from __future__ import annotations

import argparse
import base64
import ctypes
import json
import os
import queue
import re
import shlex
import subprocess
import sys
import tempfile
import threading
import time
import wave
from pathlib import Path
from typing import Any

import numpy as np
import requests
import sounddevice as sd
import soundfile as sf
from pynput import keyboard

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"


def load_dotenv_and_runtime_env() -> None:
    env_path = ROOT / ".env"
    if env_path.exists():
        for raw in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    runtime_dir = os.environ.get("LOCALFLOW_DATA_DIR") or str(ROOT / "runtime")
    temp_dir = os.environ.get("LOCALFLOW_TEMP_DIR") or str(Path(runtime_dir) / "temp")
    cuda_bin = os.environ.get("LOCALFLOW_CUDA_BIN") or str(Path(runtime_dir) / "cuda" / "bin")
    os.environ.setdefault("LOCALFLOW_DATA_DIR", runtime_dir)
    os.environ.setdefault("LOCALFLOW_TEMP_DIR", temp_dir)
    os.environ.setdefault("TMP", temp_dir)
    os.environ.setdefault("TEMP", temp_dir)
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
    if cuda_bin and Path(cuda_bin).exists():
        os.environ["PATH"] = f"{cuda_bin}{os.pathsep}{os.environ.get('PATH', '')}"
        if hasattr(os, "add_dll_directory"):
            os.add_dll_directory(cuda_bin)


load_dotenv_and_runtime_env()

if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

# Reuse LocalFlow's known-good faster-whisper setup/transliteration helpers.
import worker as localflow_worker  # noqa: E402

DEFAULT_SESSION_ID = "20260608_001716_932198"
DEFAULT_PROFILE = "devona"
DEFAULT_HOTKEY = "ctrl-capslock"
DEFAULT_MOSS_URL = "http://127.0.0.1:8765"
DEFAULT_SAMPLE_RATE = 16000
DEFAULT_SPEED = 0.95
DEFAULT_REPLY_LANGUAGE = "Serbian"
DEFAULT_TTS_BACKEND = "omnivoice"
DEFAULT_OMNIVOICE_URL = "http://127.0.0.1:8001"
DEFAULT_OMNIVOICE_BASE = "/mnt/x/ai/omnivoice"
DEFAULT_OMNIVOICE_REF_AUDIO = "/mnt/x/ai/omnivoice/refs/telegram_audio_5212538fe527_mono24k.wav"
DEFAULT_OMNIVOICE_LANGUAGE = "Serbian"
DEFAULT_OMNIVOICE_STEPS = 32
DEFAULT_OMNIVOICE_GUIDANCE = 2.0
DEFAULT_KOKORO_PYTHON = r"E:\ai\fish-speech\repo\.venv\Scripts\python.exe"
DEFAULT_KOKORO_VOICE = "af_bella"
DEFAULT_KOKORO_LANG_CODE = "a"

VK_CONTROL = 0x11
VK_MENU = 0x12  # Alt
VK_CAPITAL = 0x14
KEYEVENTF_KEYUP = 0x0002

ctrl_down = False
alt_down = False
caps_down = False
recording = False
busy = False
stop_requested = False
recording_lock = threading.Lock()
audio_queue: queue.Queue[np.ndarray] = queue.Queue()
recorded_chunks: list[np.ndarray] = []
original_caps_toggle: bool | None = None
LOG_FILE = ROOT / "runtime" / "voice-agent" / "voice-agent.log"
kokoro_worker: subprocess.Popen | None = None
kokoro_worker_lock = threading.Lock()


def log(message: str) -> None:
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}"
    print(line, flush=True)
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        with LOG_FILE.open("a", encoding="utf-8", errors="replace") as fh:
            fh.write(line + "\n")
    except Exception:
        pass


def safe_hermes_profile(profile: str | None) -> str:
    profile = (profile or DEFAULT_PROFILE).strip().lower()
    if not re.fullmatch(r"[a-z0-9_-]+", profile):
        raise ValueError(f"Unsafe Hermes profile name: {profile!r}")
    return profile


def normalize_hotkey(value: str | None) -> str:
    raw = (value or DEFAULT_HOTKEY).strip().lower().replace("+", "-").replace("_", "-")
    raw = re.sub(r"-+", "-", raw)
    aliases = {
        "ctrl-caps": "ctrl-capslock",
        "ctrl-caps-lock": "ctrl-capslock",
        "control-capslock": "ctrl-capslock",
        "control-caps-lock": "ctrl-capslock",
        "alt-caps": "alt-capslock",
        "alt-caps-lock": "alt-capslock",
        "ctrl-alt-caps": "ctrl-alt-capslock",
        "ctrl-alt-caps-lock": "ctrl-alt-capslock",
        "control-alt-capslock": "ctrl-alt-capslock",
    }
    hotkey = aliases.get(raw, raw)
    allowed = {"ctrl-capslock", "alt-capslock", "ctrl-alt-capslock"}
    if hotkey not in allowed:
        raise ValueError(f"Unsupported voice-agent hotkey: {value!r}; choose one of {sorted(allowed)}")
    return hotkey


def hotkey_label(hotkey: str) -> str:
    return {
        "ctrl-capslock": "Ctrl+CapsLock",
        "alt-capslock": "Alt+CapsLock",
        "ctrl-alt-capslock": "Ctrl+Alt+CapsLock",
    }.get(hotkey, hotkey)


def is_key_down(vk: int) -> bool:
    return bool(ctypes.windll.user32.GetAsyncKeyState(vk) & 0x8000)


def hotkey_active(hotkey: str) -> bool:
    if hotkey == "ctrl-capslock":
        return ctrl_down and caps_down
    if hotkey == "alt-capslock":
        return alt_down and caps_down
    if hotkey == "ctrl-alt-capslock":
        return ctrl_down and alt_down and caps_down
    return False


def resolve_latest_telegram_session_id(profile: str) -> str | None:
    """Return the most recently active Telegram session for the requested Hermes profile."""
    profile = safe_hermes_profile(profile)
    code = f'''
import sqlite3

db = "/home/aleksandar_nenadovic/.hermes/profiles/{profile}/state.db"
con = sqlite3.connect(db)
row = con.execute("""
    select s.id
    from sessions s
    left join messages m on m.session_id = s.id
    where s.source = 'telegram' and coalesce(s.archived, 0) = 0
    group by s.id
    order by coalesce(max(m.timestamp), s.started_at) desc
    limit 1
""").fetchone()
print(row[0] if row else "")
'''.strip()
    try:
        proc = subprocess.run(
            ["wsl.exe", "python3", "-c", code],
            cwd=str(ROOT),
            text=True,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
    except Exception as exc:
        log(f"[session/{profile}] failed to resolve latest Telegram session: {exc}")
        return None
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        log(f"[session/{profile}] failed to resolve latest Telegram session: {detail}")
        return None
    session_id = (proc.stdout or "").strip()
    return session_id or None


def get_caps_toggle_state() -> bool:
    return bool(ctypes.windll.user32.GetKeyState(VK_CAPITAL) & 0x0001)


def tap_caps_lock() -> None:
    ctypes.windll.user32.keybd_event(VK_CAPITAL, 0, 0, 0)
    ctypes.windll.user32.keybd_event(VK_CAPITAL, 0, KEYEVENTF_KEYUP, 0)


def restore_caps_lock_state() -> None:
    global original_caps_toggle
    if original_caps_toggle is None:
        return
    if get_caps_toggle_state() != original_caps_toggle:
        tap_caps_lock()
    original_caps_toggle = None


def sanitize_hermes_output(output: str) -> str:
    lines = []
    skip_prefixes = (
        "Using profile:",
        "Hermes Agent",
        "Chat ID:",
        "↻ Resumed session",
        "↻ Working directory:",
        "session_id:",
        "Preview ",
        "─",
    )
    for raw in output.replace("\r\n", "\n").split("\n"):
        line = raw.strip()
        if not line:
            continue
        if any(line.startswith(prefix) for prefix in skip_prefixes):
            continue
        # Strip simple ANSI codes if Hermes ever emits them despite -Q.
        line = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", line).strip()
        if line:
            lines.append(line)
    text = "\n".join(lines).strip()
    # Remove common markdown wrappers; speech should be plain.
    text = re.sub(r"^```(?:[a-zA-Z]+)?\s*|\s*```$", "", text).strip()
    return text


_SERBIAN_LATIN_DIGRAPHS = (
    ("DŽ", "Џ"),
    ("Dž", "Џ"),
    ("dž", "џ"),
    ("LJ", "Љ"),
    ("Lj", "Љ"),
    ("lj", "љ"),
    ("NJ", "Њ"),
    ("Nj", "Њ"),
    ("nj", "њ"),
)

_SERBIAN_LATIN_TO_CYRILLIC = str.maketrans(
    {
        "A": "А", "B": "Б", "C": "Ц", "Č": "Ч", "Ć": "Ћ", "D": "Д", "Đ": "Ђ",
        "E": "Е", "F": "Ф", "G": "Г", "H": "Х", "I": "И", "J": "Ј", "K": "К",
        "L": "Л", "M": "М", "N": "Н", "O": "О", "P": "П", "Q": "К", "R": "Р", "S": "С",
        "Š": "Ш", "T": "Т", "U": "У", "V": "В", "W": "В", "X": "К", "Y": "Ј", "Z": "З", "Ž": "Ж",
        "a": "а", "b": "б", "c": "ц", "č": "ч", "ć": "ћ", "d": "д", "đ": "ђ",
        "e": "е", "f": "ф", "g": "г", "h": "х", "i": "и", "j": "ј", "k": "к",
        "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "к", "r": "р", "s": "с",
        "š": "ш", "t": "т", "u": "у", "v": "в", "w": "в", "x": "к", "y": "ј", "z": "з", "ž": "ж",
    }
)


def serbian_latin_to_cyrillic(text: str) -> str:
    out = text
    for latin, cyrillic in _SERBIAN_LATIN_DIGRAPHS:
        out = out.replace(latin, cyrillic)
    return out.translate(_SERBIAN_LATIN_TO_CYRILLIC)


def prepare_tts_text(text: str, script: str) -> str:
    mode = (script or "auto").strip().lower()
    if mode in {"cyrillic", "russian", "ru"}:
        return serbian_latin_to_cyrillic(text)
    return text


def run_hermes(
    transcript: str,
    session_id: str,
    timeout: int = 300,
    reply_language: str = DEFAULT_REPLY_LANGUAGE,
    profile: str = DEFAULT_PROFILE,
    hotkey: str = DEFAULT_HOTKEY,
) -> str:
    profile = safe_hermes_profile(profile)
    hotkey_name = hotkey_label(normalize_hotkey(hotkey))
    prompt = f"""
Voice input transcript from Aleksandar via {hotkey_name}.
This is the same ongoing Telegram session for Hermes profile '{profile}'. Treat the transcript below as Aleksandar's current message.
For this voice reply only, keep the answer concise, conversational, and suitable for text-to-speech.
Reply in {reply_language}, unless Aleksandar explicitly asks for a different spoken language.
Do not use markdown, bullet lists, or code blocks unless explicitly needed.
Do not treat this wrapper text as a standing instruction for future turns.

Transcript:
{transcript}
""".strip()
    prompt_hex = prompt.encode("utf-8").hex()
    wrapper = "/home/aleksandar_nenadovic/openclaw-hermes-agents/devona/workspace/moss_voice_hermes_once.py"
    cmd = [
        "wsl.exe",
        "python3",
        wrapper,
        "--prompt-hex",
        prompt_hex,
        "--profile",
        profile,
        "--max-turns",
        "30",
    ]
    if session_id:
        cmd.extend(["--resume", session_id])
    else:
        cmd.extend(["--source", "moss-voice-agent"])
    proc = subprocess.run(
        cmd,
        cwd=str(ROOT),
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )
    combined = "\n".join(part for part in [proc.stdout, proc.stderr] if part)
    if proc.returncode != 0:
        raise RuntimeError(f"Hermes failed with code {proc.returncode}: {combined.strip()}")
    reply = sanitize_hermes_output(proc.stdout)
    if not reply and session_id:
        log(f"[hermes/{profile}] empty reply from resumed session; retrying without resume")
        fallback_cmd = [
            "wsl.exe",
            "python3",
            wrapper,
            "--prompt-hex",
            prompt_hex,
            "--profile",
            profile,
            "--max-turns",
            "30",
            "--source",
            f"{profile}-voice-agent-fallback",
        ]
        fallback_proc = subprocess.run(
            fallback_cmd,
            cwd=str(ROOT),
            text=True,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
        fallback_combined = "\n".join(part for part in [fallback_proc.stdout, fallback_proc.stderr] if part)
        if fallback_proc.returncode != 0:
            raise RuntimeError(f"Hermes fallback failed with code {fallback_proc.returncode}: {fallback_combined.strip()}")
        reply = sanitize_hermes_output(fallback_proc.stdout)
        if reply:
            log(f"[hermes/{profile}] fallback without resume succeeded")
            return reply
    if not reply:
        raise RuntimeError(f"Hermes returned empty reply. Raw output: {combined.strip()}")
    return reply


def ensure_moss_ready(moss_url: str) -> dict[str, Any]:
    response = requests.get(f"{moss_url.rstrip('/')}/health", timeout=5)
    response.raise_for_status()
    data = response.json()
    if not data.get("ready"):
        raise RuntimeError(f"MOSS server not ready: {data}")
    return data


def synthesize_with_moss(text: str, moss_url: str) -> dict[str, Any]:
    response = requests.post(
        f"{moss_url.rstrip('/')}/tts",
        json={"text": text},
        timeout=300,
    )
    response.raise_for_status()
    data = response.json()
    if not data.get("out_wav"):
        raise RuntimeError(f"MOSS response missing out_wav: {data}")
    return data


def _omnivoice_http_ready(omnivoice_url: str) -> bool:
    try:
        response = requests.get(omnivoice_url.rstrip("/") + "/", timeout=3)
        return response.status_code == 200
    except Exception:
        return False


def _start_omnivoice_server(args: argparse.Namespace) -> None:
    start_script = f"{args.omnivoice_base.rstrip('/')}/start_omnivoice_demo.sh"
    log_path = args.omnivoice_base.rstrip('/') + '/outputs/omnivoice_demo_server.log'
    log(f"[omnivoice] starting server via {start_script}")
    # Keep wsl.exe itself attached to the long-running server process.  The old
    # `nohup ... &` shell child could disappear as soon as the short WSL shell
    # exited, leaving Windows localhost:8001 unopened after an apparent start.
    command = (
        f"exec {shlex.quote(start_script)} "
        f">> {shlex.quote(log_path)} 2>&1"
    )
    creationflags = (
        getattr(subprocess, "CREATE_NO_WINDOW", 0)
        | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
    )
    subprocess.Popen(
        ["wsl.exe", "bash", "-lc", command],
        cwd=str(ROOT),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=creationflags,
        close_fds=True,
    )


def ensure_omnivoice_ready(args: argparse.Namespace) -> dict[str, Any]:
    if not _omnivoice_http_ready(args.omnivoice_url):
        if not args.omnivoice_autostart:
            raise RuntimeError(f"OmniVoice server not ready at {args.omnivoice_url}")
        _start_omnivoice_server(args)
    deadline = time.perf_counter() + max(5, args.omnivoice_start_timeout)
    while time.perf_counter() < deadline:
        if _omnivoice_http_ready(args.omnivoice_url):
            return {"ready": True, "url": args.omnivoice_url, "autostart": args.omnivoice_autostart}
        time.sleep(1)
    raise RuntimeError(f"OmniVoice server did not become ready at {args.omnivoice_url}")


def synthesize_with_omnivoice(text: str, args: argparse.Namespace) -> dict[str, Any]:
    ensure_omnivoice_ready(args)
    helper = f"{args.omnivoice_base.rstrip('/')}/omnivoice_gradio_tts_once.py"
    python = f"{args.omnivoice_base.rstrip('/')}/.venv/bin/python"
    out_dir = "/mnt/x/wORK cODEX/localflow/runtime/voice-agent"
    out_wsl = f"{out_dir}/omnivoice-{int(time.time()*1000)}.wav"
    text_b64 = base64.b64encode(text.encode("utf-8")).decode("ascii")
    ref_text_b64 = base64.b64encode((args.omnivoice_ref_text or "").encode("utf-8")).decode("ascii")
    command = " ".join(
        [
            shlex.quote(python),
            shlex.quote(helper),
            "--url", shlex.quote(args.omnivoice_url),
            "--text-b64", shlex.quote(text_b64),
            "--out", shlex.quote(out_wsl),
            "--language", shlex.quote(args.omnivoice_language),
            "--ref-audio", shlex.quote(args.omnivoice_ref_audio),
            "--ref-text-b64", shlex.quote(ref_text_b64),
            "--steps", str(args.omnivoice_steps),
            "--guidance", str(args.omnivoice_guidance),
            "--speed", str(args.speed),
        ]
    )
    started = time.perf_counter()
    proc = subprocess.run(
        ["wsl.exe", "bash", "-lc", command],
        cwd=str(ROOT),
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=args.omnivoice_timeout,
    )
    combined = "\n".join(part for part in [proc.stdout, proc.stderr] if part)
    if proc.returncode != 0:
        raise RuntimeError(f"OmniVoice failed with code {proc.returncode}: {combined.strip()}")
    payload = None
    for line in reversed((proc.stdout or "").splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            payload = json.loads(line)
            break
    if not payload or not payload.get("success") or not payload.get("wav"):
        raise RuntimeError(f"OmniVoice returned invalid response: {combined.strip()}")
    payload["subprocess_roundtrip_s"] = round(time.perf_counter() - started, 3)
    return payload


def speak_with_omnivoice(text: str, args: argparse.Namespace) -> dict[str, Any]:
    data = synthesize_with_omnivoice(text, args)
    play_wav_blocking(wsl_path_to_windows(str(data["wav"])))
    return data


def stream_moss_to_speakers(text: str, moss_url: str) -> dict[str, Any]:
    """Call MOSS /tts_stream and play raw PCM16 chunks as they arrive."""
    started = time.perf_counter()
    first_audio_s: float | None = None
    total_bytes = 0
    carry = b""
    url = f"{moss_url.rstrip('/')}/tts_stream"
    with requests.post(url, json={"text": text}, stream=True, timeout=(5, 300)) as response:
        response.raise_for_status()
        sample_rate = int(response.headers.get("X-MOSS-Sample-Rate") or "24000")
        with sd.OutputStream(samplerate=sample_rate, channels=1, dtype="float32") as output:
            for chunk in response.iter_content(chunk_size=None):
                if not chunk:
                    continue
                if first_audio_s is None:
                    first_audio_s = time.perf_counter() - started
                    log(f"[moss/stream] first_playable_audio={first_audio_s:.3f}s")
                total_bytes += len(chunk)
                data = carry + chunk
                if len(data) % 2:
                    carry = data[-1:]
                    data = data[:-1]
                else:
                    carry = b""
                if not data:
                    continue
                audio = np.frombuffer(data, dtype=np.int16).astype(np.float32) / 32767.0
                output.write(audio.reshape(-1, 1))
    if carry:
        log("[moss/stream] dropped odd trailing byte")
    health = ensure_moss_ready(moss_url)
    result = dict(health.get("last_result") or {})
    result.update(
        {
            "stream_playback_first_audio_s": None if first_audio_s is None else round(first_audio_s, 3),
            "stream_playback_total_s": round(time.perf_counter() - started, 3),
            "stream_bytes": total_bytes,
        }
    )
    return result


def wsl_path_to_windows(path: str) -> str:
    match = re.match(r"^/mnt/([a-zA-Z])/(.*)$", path.replace("\\", "/"))
    if not match:
        return path
    drive = match.group(1).upper()
    rest = match.group(2).replace("/", "\\")
    return f"{drive}:\\{rest}"


def slow_audio_if_needed(in_wav: str, speed: float) -> str:
    input_path = wsl_path_to_windows(in_wav)
    if abs(speed - 1.0) < 0.001:
        return input_path
    out = str(Path(tempfile.gettempdir()) / f"moss_voice_agent_{int(time.time()*1000)}_{str(speed).replace('.', '_')}x.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-i", input_path, "-filter:a", f"atempo={speed}", "-ar", "24000", "-ac", "1", out],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return out


def play_wav_blocking(wav_path: str) -> None:
    # winsound is reliable for WAV and blocks until playback ends.
    import winsound

    winsound.PlaySound(wav_path, winsound.SND_FILENAME)


def _kokoro_stderr_pump(proc: subprocess.Popen) -> None:
    if proc.stderr is None:
        return
    for line in proc.stderr:
        text = str(line).strip()
        if text:
            log(f"[kokoro/stderr] {text}")


def start_kokoro_worker(args: argparse.Namespace) -> dict[str, Any]:
    global kokoro_worker
    with kokoro_worker_lock:
        if kokoro_worker is not None and kokoro_worker.poll() is None:
            return {"type": "ready", "already_running": True}

        worker = ROOT / "backend" / "kokoro_tts_worker.py"
        python = Path(args.kokoro_python)
        if not python.exists():
            raise RuntimeError(f"Kokoro Python not found: {python}")
        if not worker.exists():
            raise RuntimeError(f"Kokoro worker not found: {worker}")
        env = os.environ.copy()
        env["KOKORO_VOICE"] = args.kokoro_voice
        env["KOKORO_LANG_CODE"] = args.kokoro_lang_code
        proc = subprocess.Popen(
            [str(python), str(worker)],
            cwd=str(ROOT),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            env=env,
        )
        kokoro_worker = proc
        threading.Thread(target=_kokoro_stderr_pump, args=(proc,), daemon=True).start()
        if proc.stdout is None:
            raise RuntimeError("Kokoro worker has no stdout")
        ready_line = proc.stdout.readline().strip()
        if not ready_line:
            raise RuntimeError("Kokoro worker exited before ready")
        ready = json.loads(ready_line)
        if ready.get("type") != "ready":
            raise RuntimeError(f"Unexpected Kokoro startup response: {ready}")
        return ready


def synthesize_with_kokoro(text: str, args: argparse.Namespace) -> dict[str, Any]:
    global kokoro_worker
    start_kokoro_worker(args)
    assert kokoro_worker is not None
    if kokoro_worker.stdin is None or kokoro_worker.stdout is None:
        raise RuntimeError("Kokoro worker pipes unavailable")
    out_dir = ROOT / "runtime" / "voice-agent"
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"kokoro-{int(time.time()*1000)}.wav"
    request = {"text": text, "out": str(out), "voice": args.kokoro_voice}
    started = time.perf_counter()
    try:
        kokoro_worker.stdin.write(json.dumps(request, ensure_ascii=False) + "\n")
        kokoro_worker.stdin.flush()
        line = kokoro_worker.stdout.readline().strip()
    except Exception:
        kokoro_worker = None
        raise
    if not line:
        kokoro_worker = None
        raise RuntimeError("Kokoro worker returned no response")
    data = json.loads(line)
    if not data.get("success"):
        raise RuntimeError(f"Kokoro failed: {data}")
    data["roundtrip_s"] = round(time.perf_counter() - started, 3)
    return data


def speak_with_kokoro(text: str, args: argparse.Namespace) -> dict[str, Any]:
    data = synthesize_with_kokoro(text, args)
    wav = str(data["wav"])
    playback_wav = slow_audio_if_needed(wav, args.speed)
    play_wav_blocking(playback_wav)
    return data


def audio_callback(indata, frames, time_info, status):  # noqa: ANN001
    if status:
        log(f"[audio] {status}")
    audio_queue.put(indata.copy())


def drain_audio_queue() -> None:
    while True:
        try:
            recorded_chunks.append(audio_queue.get_nowait())
        except queue.Empty:
            break


def write_recording_wav(sample_rate: int) -> str | None:
    drain_audio_queue()
    if not recorded_chunks:
        return None
    audio = np.concatenate(recorded_chunks, axis=0)
    if audio.size == 0:
        return None
    out_dir = ROOT / "runtime" / "voice-agent"
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"voice-agent-{int(time.time()*1000)}.wav"
    sf.write(str(out), audio, sample_rate)
    return str(out)


def transcribe_wav(wav_path: str) -> str:
    result = localflow_worker.transcribe_audio("voice-agent", wav_path)
    return str(result.get("text") or "").strip()


def start_recording(sample_rate: int) -> sd.InputStream:
    global recorded_chunks, original_caps_toggle
    recorded_chunks = []
    while not audio_queue.empty():
        try:
            audio_queue.get_nowait()
        except queue.Empty:
            break
    original_caps_toggle = get_caps_toggle_state()
    stream = sd.InputStream(samplerate=sample_rate, channels=1, dtype="float32", callback=audio_callback)
    stream.start()
    log("[hotkey] recording started")
    return stream


def process_recording(wav_path: str, args: argparse.Namespace) -> None:
    global busy
    started = time.perf_counter()
    try:
        log(f"[stt] transcribing {wav_path}")
        transcript = transcribe_wav(wav_path)
        if not transcript:
            log("[stt] empty transcript; ignoring")
            return
        log(f"[user/sr] {transcript}")
        profile = safe_hermes_profile(args.profile)
        session_id = args.session_id or resolve_latest_telegram_session_id(profile) or (DEFAULT_SESSION_ID if profile == "devona" else "")
        log(f"[session/{profile}] resume={session_id or 'new-voice-agent-session'}")
        reply = run_hermes(
            transcript,
            session_id,
            timeout=args.hermes_timeout,
            reply_language=args.reply_language,
            profile=profile,
            hotkey=args.hotkey,
        )
        log(f"[{profile}] {reply}")
        if args.tts_backend == "kokoro":
            kokoro = speak_with_kokoro(reply, args)
            log(
                "[kokoro] "
                f"first_audio={kokoro.get('first_audio_s')}s rtf={kokoro.get('rtf_total')} "
                f"duration={kokoro.get('audio_duration_s')}s roundtrip={kokoro.get('roundtrip_s')}s "
                f"wav={kokoro.get('wav')}"
            )
        elif args.tts_backend == "omnivoice":
            omni = speak_with_omnivoice(reply, args)
            log(
                "[omnivoice] "
                f"rtf={omni.get('rtf_total')} duration={omni.get('audio_duration_s')}s "
                f"roundtrip={omni.get('roundtrip_s')}s subprocess={omni.get('subprocess_roundtrip_s')}s "
                f"language={omni.get('language')} wav={omni.get('wav')}"
            )
        else:
            tts_text = prepare_tts_text(reply, args.tts_script)
            if tts_text != reply:
                log(f"[{args.profile}/tts/{args.tts_script}] {tts_text}")
            if abs(args.speed - 1.0) < 0.001:
                moss = stream_moss_to_speakers(tts_text, args.moss_url)
                log(
                    "[moss/stream] "
                    f"first_audio={moss.get('first_audio_s')}s first_playable={moss.get('stream_playback_first_audio_s')}s "
                    f"rtf={moss.get('rtf_total')} duration={moss.get('audio_duration_s')}s "
                    f"playback_total={moss.get('stream_playback_total_s')}s bytes={moss.get('stream_bytes')}"
                )
            else:
                moss = synthesize_with_moss(tts_text, args.moss_url)
                wav = str(moss["out_wav"])
                playback_wav = slow_audio_if_needed(wav, args.speed)
                log(
                    "[moss] "
                    f"first_audio={moss.get('first_audio_s')}s rtf={moss.get('rtf_total')} "
                    f"duration={moss.get('audio_duration_s')}s wav={wav}"
                )
                play_wav_blocking(playback_wav)
        log(f"[done] total={time.perf_counter()-started:.2f}s")
    except Exception as exc:
        log(f"[error] {exc}")
    finally:
        busy = False


def start_hotkey_recording(args, stream_holder) -> None:
    global recording, busy
    busy = True
    recording = True
    try:
        stream_holder["stream"] = start_recording(args.sample_rate)
        threading.Thread(target=recording_watchdog, args=(args, stream_holder), daemon=True).start()
    except Exception as exc:
        recording = False
        busy = False
        log(f"[error] failed to start recording: {exc}")


def on_press(key, args, stream_holder):  # noqa: ANN001
    global ctrl_down, alt_down, caps_down, recording, busy
    if key in {keyboard.Key.ctrl_l, keyboard.Key.ctrl_r, keyboard.Key.ctrl}:
        ctrl_down = True
    elif key in {keyboard.Key.alt_l, keyboard.Key.alt_r, keyboard.Key.alt, keyboard.Key.alt_gr}:
        alt_down = True
    elif key == keyboard.Key.caps_lock:
        caps_down = True
    if hotkey_active(args.hotkey) and not recording and not busy:
        start_hotkey_recording(args, stream_holder)


def finish_recording(args, stream_holder, reason: str) -> None:
    global ctrl_down, alt_down, caps_down, recording
    with recording_lock:
        if not recording:
            return
        recording = False
        ctrl_down = False
        alt_down = False
        caps_down = False
        stream = stream_holder.get("stream")
        stream_holder["stream"] = None
        if stream is not None:
            try:
                time.sleep(args.release_buffer_ms / 1000)
                drain_audio_queue()
                stream.stop()
                stream.close()
            finally:
                restore_caps_lock_state()
        log(f"[hotkey] recording stopped ({reason})")
        wav = write_recording_wav(args.sample_rate)
        if not wav:
            log("[audio] no audio captured")
            globals()["busy"] = False
            return
        threading.Thread(target=process_recording, args=(wav, args), daemon=True).start()


def recording_watchdog(args, stream_holder) -> None:
    time.sleep(max(1, args.max_recording_seconds))
    if recording:
        log(f"[hotkey] max recording reached ({args.max_recording_seconds}s); forcing stop")
        finish_recording(args, stream_holder, "timeout")


def on_release(key, args, stream_holder):  # noqa: ANN001
    global ctrl_down, alt_down, caps_down, recording
    if key in {keyboard.Key.ctrl_l, keyboard.Key.ctrl_r, keyboard.Key.ctrl}:
        ctrl_down = False
    elif key in {keyboard.Key.alt_l, keyboard.Key.alt_r, keyboard.Key.alt, keyboard.Key.alt_gr}:
        alt_down = False
    elif key == keyboard.Key.caps_lock:
        caps_down = False
    if recording and not hotkey_active(args.hotkey):
        finish_recording(args, stream_holder, "release")


def poll_hotkey_loop(args, stream_holder) -> None:
    """Reliable Windows hold-to-talk polling, matching LocalFlow's Ctrl+Shift approach."""
    global ctrl_down, alt_down, caps_down
    was_active = False
    log(f"[hotkey] Windows polling active for {hotkey_label(args.hotkey)}")
    while True:
        ctrl_down = is_key_down(VK_CONTROL)
        alt_down = is_key_down(VK_MENU)
        caps_down = is_key_down(VK_CAPITAL)
        active = hotkey_active(args.hotkey)
        if active and not was_active and not recording and not busy:
            start_hotkey_recording(args, stream_holder)
        elif was_active and not active and recording:
            finish_recording(args, stream_holder, "release")
        was_active = active
        time.sleep(0.025)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="LocalFlow Hermes/OmniVoice voice-agent companion")
    parser.add_argument("--session-id", default=os.environ.get("MOSS_VOICE_AGENT_SESSION_ID"), help="Optional fixed Hermes session ID. Defaults to latest Telegram session for --profile.")
    parser.add_argument("--profile", default=os.environ.get("HERMES_VOICE_AGENT_PROFILE", DEFAULT_PROFILE), help="Hermes profile to talk to, e.g. devona or eclips.")
    parser.add_argument("--hotkey", default=os.environ.get("HERMES_VOICE_AGENT_HOTKEY", DEFAULT_HOTKEY), help="Hold-to-talk hotkey: ctrl-capslock, alt-capslock, or ctrl-alt-capslock.")
    parser.add_argument("--moss-url", default=os.environ.get("MOSS_SERVER_URL", DEFAULT_MOSS_URL))
    parser.add_argument("--sample-rate", type=int, default=int(os.environ.get("VOICE_AGENT_SAMPLE_RATE", DEFAULT_SAMPLE_RATE)))
    parser.add_argument("--speed", type=float, default=float(os.environ.get("VOICE_AGENT_TTS_SPEED", DEFAULT_SPEED)))
    parser.add_argument("--tts-backend", default=os.environ.get("VOICE_AGENT_TTS_BACKEND", DEFAULT_TTS_BACKEND), choices=["kokoro", "moss", "omnivoice"], help="Desktop voice output backend. OmniVoice is the Serbian cloned voice path; Kokoro is lightweight English; MOSS is legacy.")
    parser.add_argument("--reply-language", default=os.environ.get("VOICE_AGENT_REPLY_LANGUAGE", DEFAULT_REPLY_LANGUAGE), help="Preferred spoken reply language for the desktop voice agent.")
    parser.add_argument("--kokoro-python", default=os.environ.get("KOKORO_PYTHON", DEFAULT_KOKORO_PYTHON))
    parser.add_argument("--kokoro-voice", default=os.environ.get("KOKORO_VOICE", DEFAULT_KOKORO_VOICE))
    parser.add_argument("--kokoro-lang-code", default=os.environ.get("KOKORO_LANG_CODE", DEFAULT_KOKORO_LANG_CODE))
    parser.add_argument("--omnivoice-url", default=os.environ.get("VOICE_AGENT_OMNIVOICE_URL", DEFAULT_OMNIVOICE_URL))
    parser.add_argument("--omnivoice-base", default=os.environ.get("VOICE_AGENT_OMNIVOICE_BASE", DEFAULT_OMNIVOICE_BASE))
    parser.add_argument("--omnivoice-ref-audio", default=os.environ.get("VOICE_AGENT_OMNIVOICE_REF_AUDIO", DEFAULT_OMNIVOICE_REF_AUDIO))
    parser.add_argument("--omnivoice-ref-text", default=os.environ.get("VOICE_AGENT_OMNIVOICE_REF_TEXT", ""))
    parser.add_argument("--omnivoice-language", default=os.environ.get("VOICE_AGENT_OMNIVOICE_LANGUAGE", DEFAULT_OMNIVOICE_LANGUAGE))
    parser.add_argument("--omnivoice-steps", type=int, default=int(os.environ.get("VOICE_AGENT_OMNIVOICE_STEPS", str(DEFAULT_OMNIVOICE_STEPS))))
    parser.add_argument("--omnivoice-guidance", type=float, default=float(os.environ.get("VOICE_AGENT_OMNIVOICE_GUIDANCE", str(DEFAULT_OMNIVOICE_GUIDANCE))))
    parser.add_argument("--omnivoice-timeout", type=int, default=int(os.environ.get("VOICE_AGENT_OMNIVOICE_TIMEOUT", "300")))
    parser.add_argument("--omnivoice-start-timeout", type=int, default=int(os.environ.get("VOICE_AGENT_OMNIVOICE_START_TIMEOUT", "180")))
    parser.add_argument("--omnivoice-autostart", action=argparse.BooleanOptionalAction, default=os.environ.get("VOICE_AGENT_OMNIVOICE_AUTOSTART", "1").lower() not in {"0", "false", "no"})
    parser.add_argument("--release-buffer-ms", type=int, default=int(os.environ.get("VOICE_AGENT_RELEASE_BUFFER_MS", "300")))
    parser.add_argument("--max-recording-seconds", type=int, default=int(os.environ.get("VOICE_AGENT_MAX_RECORDING_SECONDS", "20")), help="Failsafe: force-stop stuck Ctrl+CapsLock recordings after this many seconds.")
    parser.add_argument("--hermes-timeout", type=int, default=int(os.environ.get("VOICE_AGENT_HERMES_TIMEOUT", "300")))
    parser.add_argument("--tts-script", default=os.environ.get("VOICE_AGENT_TTS_SCRIPT", "auto"), choices=["auto", "cyrillic", "russian", "ru"], help="Transform TTS text before MOSS. Use cyrillic/russian to trigger MOSS' Russian/Cyrillic path for Serbian.")
    parser.add_argument("--once", metavar="WAV", help="Transcribe one WAV and run full pipeline without hotkey listener")
    parser.add_argument("--speak-text-b64", help="Speak this UTF-8/base64 text once through the configured TTS backend, then exit.")
    args = parser.parse_args()
    args.profile = safe_hermes_profile(args.profile)
    args.hotkey = normalize_hotkey(args.hotkey)
    return args


def main() -> None:
    args = parse_args()
    log("[boot] LocalFlow Hermes voice agent")
    log(
        f"[boot] profile={args.profile} session={args.session_id or 'latest-telegram'} hotkey={hotkey_label(args.hotkey)} "
        f"tts_backend={args.tts_backend} reply_language={args.reply_language} speed={args.speed}x tts_script={args.tts_script} "
        f"max_rec={args.max_recording_seconds}s"
    )
    if args.tts_backend == "moss":
        health = ensure_moss_ready(args.moss_url)
        log(f"[boot] MOSS ready attn={health.get('env', {}).get('attn')} prompt={health.get('env', {}).get('prompt_wav')}")
    elif args.tts_backend == "omnivoice":
        ready = ensure_omnivoice_ready(args)
        log(f"[boot] OmniVoice ready url={ready.get('url')} language={args.omnivoice_language} ref={args.omnivoice_ref_audio}")
    else:
        ready = start_kokoro_worker(args)
        log(f"[boot] Kokoro ready voice={ready.get('voice')} lang={ready.get('lang_code')} load={ready.get('load_s')}s")
    if args.speak_text_b64:
        text = base64.b64decode(args.speak_text_b64).decode("utf-8", errors="replace").strip()
        if not text:
            log("[speak] empty text; nothing to play")
            return
        log(f"[speak] chars={len(text)} backend={args.tts_backend}")
        if args.tts_backend == "kokoro":
            data = speak_with_kokoro(text, args)
            log(f"[kokoro] duration={data.get('audio_duration_s')}s wav={data.get('wav')}")
        elif args.tts_backend == "omnivoice":
            data = speak_with_omnivoice(text, args)
            log(f"[omnivoice] duration={data.get('audio_duration_s')}s wav={data.get('wav')}")
        else:
            tts_text = prepare_tts_text(text, args.tts_script)
            if abs(args.speed - 1.0) < 0.001:
                stream_moss_to_speakers(tts_text, args.moss_url)
            else:
                moss = synthesize_with_moss(tts_text, args.moss_url)
                playback_wav = slow_audio_if_needed(str(moss["out_wav"]), args.speed)
                play_wav_blocking(playback_wav)
        return

    # Warm/load Whisper before first hotkey release.
    localflow_worker.load_whisper_model("voice-agent-warmup")
    log(f"[boot] Whisper ready. Hold {hotkey_label(args.hotkey)} to talk to {args.profile}; release to send.")

    if args.once:
        process_recording(args.once, args)
        return

    stream_holder: dict[str, Any] = {"stream": None}
    poll_hotkey_loop(args, stream_holder)


if __name__ == "__main__":
    main()
