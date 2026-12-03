from __future__ import annotations

import asyncio
import base64
import cgi
import io
import json
import os
import re
import shlex
import subprocess
import sys
import tempfile
import threading
import time

import urllib.error
import urllib.parse
import urllib.request
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

HOST = os.environ.get("DOGRAH_LOCAL_VOICE_BRIDGE_HOST", "0.0.0.0")
PORT = int(os.environ.get("DOGRAH_LOCAL_VOICE_BRIDGE_PORT", "8766"))
OMNIVOICE_URL = os.environ.get("VOICE_AGENT_OMNIVOICE_URL", "http://127.0.0.1:8001")
OMNIVOICE_BASE = os.environ.get("VOICE_AGENT_OMNIVOICE_BASE", "/mnt/x/ai/omnivoice")
OMNIVOICE_REF_AUDIO = os.environ.get(
    "VOICE_AGENT_OMNIVOICE_REF_AUDIO",
    "/mnt/x/ai/omnivoice/refs/telegram_audio_5212538fe527_mono24k.wav",
)
OMNIVOICE_REF_TEXT = os.environ.get("VOICE_AGENT_OMNIVOICE_REF_TEXT", "")
OMNIVOICE_LANGUAGE = os.environ.get("VOICE_AGENT_OMNIVOICE_LANGUAGE", "Serbian")
OMNIVOICE_STEPS = int(os.environ.get("VOICE_AGENT_OMNIVOICE_STEPS", "32"))
OMNIVOICE_GUIDANCE = float(os.environ.get("VOICE_AGENT_OMNIVOICE_GUIDANCE", "2.0"))
DEFAULT_SPEED = float(os.environ.get("VOICE_AGENT_TTS_SPEED", "0.95"))
TTS_BACKEND = os.environ.get("VOICE_AGENT_TTS_BACKEND", "omnivoice").strip().lower()
EDGE_TTS_VOICE = os.environ.get("VOICE_AGENT_EDGE_TTS_VOICE", "sr-RS-SophieNeural")
EDGE_TTS_SAMPLE_RATE = int(os.environ.get("VOICE_AGENT_EDGE_TTS_SAMPLE_RATE", "24000"))
TTS_KEEPALIVE_SECONDS = int(os.environ.get("VOICE_AGENT_TTS_KEEPALIVE_SECONDS", "240"))
TTS_KEEPALIVE_TEXT = os.environ.get("VOICE_AGENT_TTS_KEEPALIVE_TEXT", "Da.")
OLLAMA_URL = os.environ.get("DOGRAH_LOCAL_LLM_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
DEFAULT_LLM_MODEL = os.environ.get("DOGRAH_LOCAL_LLM_MODEL", "gemma4:e4b")
LLM_PROVIDER = os.environ.get("DOGRAH_LOCAL_LLM_PROVIDER", "ollama").strip().lower()
STT_MODEL_ID = os.environ.get("DOGRAH_LOCAL_STT_MODEL", "whisper-large-v3")
CODEX_HOME = os.environ.get("DOGRAH_CODEX_HOME") or "/mnt/c/Users/Eventide/.codex"
CODEX_BIN = (
    os.environ.get("DOGRAH_CODEX_BIN")
    or "/home/aleksandar_nenadovic/.hermes/profiles/devona/home/.local/node-v24.11.1-linux-x64/bin/codex"
)
CODEX_TIMEOUT = int(os.environ.get("DOGRAH_CODEX_TIMEOUT") or "180")
OPENAI_BASE_URL = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY") or os.environ.get("DOGRAH_OPENAI_API_KEY")
OPENAI_TIMEOUT = int(os.environ.get("DOGRAH_OPENAI_TIMEOUT", "45"))
OPENAI_REASONING_EFFORT = os.environ.get("DOGRAH_OPENAI_REASONING_EFFORT", "minimal")
OUT_DIR = Path(os.environ.get("LOCALFLOW_TEMP_DIR", str(ROOT / "runtime" / "temp"))) / "dograh-bridge"
LOG_FILE = ROOT / "runtime" / "dograh-local-voice-bridge.log"


def load_localflow_env() -> None:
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


load_localflow_env()

# Reuse the exact LocalFlow Whisper stack used by Ctrl+Shift / Ctrl+CapsLock.
import worker as localflow_worker  # noqa: E402


def log(msg: str) -> None:
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}"
    print(line, flush=True)
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        with LOG_FILE.open("a", encoding="utf-8", errors="replace") as fh:
            fh.write(line + "\n")
    except Exception:
        pass


def wsl_path_to_windows(path: str) -> str:
    m = re.match(r"^/mnt/([a-zA-Z])/(.*)$", path.replace("\\", "/"))
    if not m:
        return path
    rest = m.group(2).replace('/', '\\')
    return f"{m.group(1).upper()}:\\{rest}"


def synthesize_omnivoice(text: str, speed: float) -> bytes:
    if not text.strip():
        raise ValueError("empty text")
    helper = f"{OMNIVOICE_BASE.rstrip('/')}/omnivoice_gradio_tts_once.py"
    python = f"{OMNIVOICE_BASE.rstrip('/')}/.venv/bin/python"
    out_wsl = f"/mnt/x/wORK cODEX/localflow/runtime/dograh-bridge/omnivoice-{int(time.time()*1000)}-{uuid.uuid4().hex[:8]}.wav"
    text_b64 = base64.b64encode(text.encode("utf-8")).decode("ascii")
    ref_text_b64 = base64.b64encode(OMNIVOICE_REF_TEXT.encode("utf-8")).decode("ascii")
    command = " ".join(
        [
            shlex.quote(python),
            shlex.quote(helper),
            "--url", shlex.quote(OMNIVOICE_URL),
            "--text-b64", shlex.quote(text_b64),
            "--out", shlex.quote(out_wsl),
            "--language", shlex.quote(OMNIVOICE_LANGUAGE),
            "--ref-audio", shlex.quote(OMNIVOICE_REF_AUDIO),
            "--ref-text-b64", shlex.quote(ref_text_b64),
            "--steps", str(OMNIVOICE_STEPS),
            "--guidance", str(OMNIVOICE_GUIDANCE),
            "--speed", str(speed),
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
        timeout=int(os.environ.get("DOGRAH_OMNIVOICE_TIMEOUT", "180")),
    )
    combined = "\n".join(p for p in [proc.stdout, proc.stderr] if p)
    if proc.returncode != 0:
        raise RuntimeError(f"OmniVoice failed code={proc.returncode}: {combined[-2000:]}")
    payload = None
    for line in reversed((proc.stdout or "").splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            payload = json.loads(line)
            break
    if not payload or not payload.get("success") or not payload.get("wav"):
        raise RuntimeError(f"OmniVoice invalid response: {combined[-2000:]}")
    wav_path = Path(wsl_path_to_windows(str(payload["wav"])))
    data = wav_path.read_bytes()
    log(f"tts ok chars={len(text)} seconds={time.perf_counter()-started:.2f} wav={wav_path}")
    return data


def cleanup_old_tts_artifacts(max_age_seconds: int = 1800) -> None:
    """Keep periodic warmup from filling the LocalFlow temp folder."""
    cutoff = time.time() - max_age_seconds
    for pattern in ("omnivoice-*.wav", "edge-*.mp3", "edge-*.wav", "edge-*.pcm"):
        for path in OUT_DIR.glob(pattern):
            try:
                if path.stat().st_mtime < cutoff:
                    path.unlink(missing_ok=True)
            except OSError:
                pass


def wav_bytes_to_pcm(wav_data: bytes) -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as fh:
        fh.write(wav_data)
        tmp = fh.name
    try:
        with wave.open(tmp, "rb") as wf:
            return wf.readframes(wf.getnframes())
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


def _edge_rate_from_speed(speed: float) -> str:
    pct = int(round((speed - 1.0) * 100))
    pct = max(-50, min(50, pct))
    return f"{pct:+d}%"


async def _edge_tts_to_mp3(text: str, mp3_path: Path, speed: float) -> None:
    import edge_tts
    communicate = edge_tts.Communicate(
        text,
        EDGE_TTS_VOICE,
        rate=_edge_rate_from_speed(speed),
        connect_timeout=5,
        receive_timeout=30,
    )
    await communicate.save(str(mp3_path))


def synthesize_edge_tts(text: str, speed: float, response_format: str = "pcm") -> tuple[bytes, str]:
    if not text.strip():
        raise ValueError("empty text")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    stem = f"edge-{int(time.time()*1000)}-{uuid.uuid4().hex[:8]}"
    mp3_path = OUT_DIR / f"{stem}.mp3"
    out_path = OUT_DIR / (f"{stem}.wav" if response_format != "pcm" else f"{stem}.pcm")
    asyncio.run(_edge_tts_to_mp3(text, mp3_path, speed))
    ffmpeg_cmd = [
        "ffmpeg.exe",
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        "-i", str(mp3_path),
        "-ac", "1",
        "-ar", str(EDGE_TTS_SAMPLE_RATE),
    ]
    if response_format == "pcm":
        ffmpeg_cmd += ["-f", "s16le", "-acodec", "pcm_s16le", str(out_path)]
        content_type = "audio/pcm"
    else:
        ffmpeg_cmd += ["-acodec", "pcm_s16le", str(out_path)]
        content_type = "audio/wav"
    proc = subprocess.run(ffmpeg_cmd, text=True, capture_output=True, timeout=20)
    if proc.returncode != 0:
        raise RuntimeError(f"edge ffmpeg failed code={proc.returncode}: {(proc.stderr or proc.stdout)[-1000:]}")
    data = out_path.read_bytes()
    log(f"tts ok backend=edge voice={EDGE_TTS_VOICE} chars={len(text)} seconds={time.perf_counter()-started:.2f} format={response_format} bytes={len(data)}")
    return data, content_type


def transcribe_localflow(audio_bytes: bytes, suffix: str = ".wav", language: str | None = None) -> dict[str, Any]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    in_path = OUT_DIR / f"stt-{int(time.time()*1000)}-{uuid.uuid4().hex[:8]}{suffix or '.wav'}"
    in_path.write_bytes(audio_bytes)
    old_lang = os.environ.get("LOCALFLOW_WHISPER_LANGUAGE")
    if language:
        os.environ["LOCALFLOW_WHISPER_LANGUAGE"] = language
    try:
        result = localflow_worker.transcribe_audio(uuid.uuid4().hex, str(in_path))
    finally:
        if language:
            if old_lang is None:
                os.environ.pop("LOCALFLOW_WHISPER_LANGUAGE", None)
            else:
                os.environ["LOCALFLOW_WHISPER_LANGUAGE"] = old_lang
    log(f"stt ok bytes={len(audio_bytes)} text_chars={len(result.get('text') or '')}")
    return result


def strip_thinking(text: str, *, trim: bool = True) -> str:
    """Remove accidental reasoning blocks if a backend ignores think=False."""
    if not text:
        return text
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<think>.*", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"</?think>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"(?im)^\s*(thinking|reasoning|chain[- ]of[- ]thought|razmišljanje)\s*:\s*.*$", "", text)
    return text.strip() if trim else text


def build_ollama_payload(req: dict[str, Any], *, stream: bool) -> dict[str, Any]:
    messages = list(req.get("messages") or [])
    guard = (
        "Ne prikazuj thinking/reasoning i ne koristi <think> blokove. "
        "Za srpski razgovor odgovaraj prirodno srpskom latinicom, kratko i pogodno za voice call."
    )
    if messages and messages[0].get("role") == "system":
        messages[0] = {**messages[0], "content": f"{guard}\n\n{messages[0].get('content', '')}"}
    else:
        messages.insert(0, {"role": "system", "content": guard})

    options: dict[str, Any] = {}
    if "temperature" in req and req["temperature"] is not None:
        options["temperature"] = req["temperature"]
    if "top_p" in req and req["top_p"] is not None:
        options["top_p"] = req["top_p"]
    max_voice_tokens = int(os.environ.get("DOGRAH_LOCAL_LLM_MAX_TOKENS", "64"))
    if "max_tokens" in req and req["max_tokens"] is not None:
        try:
            options["num_predict"] = min(int(req["max_tokens"]), max_voice_tokens)
        except (TypeError, ValueError):
            options["num_predict"] = max_voice_tokens
    options.setdefault("temperature", 0.1)
    options.setdefault("top_p", 0.8)
    options.setdefault("num_ctx", int(os.environ.get("DOGRAH_LOCAL_LLM_NUM_CTX", "2048")))
    options.setdefault("num_predict", max_voice_tokens)

    return {
        "model": req.get("model") or DEFAULT_LLM_MODEL,
        "messages": messages,
        "stream": stream,
        "think": False,
        # Do not keep large local LLMs resident after a voice turn; Aleksandar's workstation
        # becomes sluggish when Gemma/Qwen remain in VRAM/RAM.
        "keep_alive": os.environ.get("DOGRAH_LOCAL_LLM_KEEP_ALIVE", "0s"),
        "options": options,
    }


def ollama_chat(req: dict[str, Any]) -> dict[str, Any]:
    model = req.get("model") or DEFAULT_LLM_MODEL
    payload = build_ollama_payload(req, stream=False)
    started = time.perf_counter()
    http_req = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(http_req, timeout=int(os.environ.get("DOGRAH_LOCAL_LLM_TIMEOUT", "90"))) as resp:
        data = json.loads(resp.read().decode("utf-8", errors="replace"))
    text = strip_thinking(((data.get("message") or {}).get("content") or ""))
    log(f"llm ok provider=ollama model={model} stream=false chars={len(text)} seconds={time.perf_counter()-started:.2f}")
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": model,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
        "usage": {
            "prompt_tokens": data.get("prompt_eval_count", 0) or 0,
            "completion_tokens": data.get("eval_count", 0) or 0,
            "total_tokens": (data.get("prompt_eval_count", 0) or 0) + (data.get("eval_count", 0) or 0),
        },
    }


def build_codex_prompt(req: dict[str, Any]) -> str:
    """Render OpenAI-style chat messages as a single Codex exec prompt.

    Dograh needs a final assistant text for voice calls. We run Codex in
    read-only, ephemeral mode using ChatGPT/Codex OAuth from CODEX_HOME, not an
    API key, and ask it to answer directly without workspace/tool behavior.
    """
    messages = list(req.get("messages") or [])
    guard = (
        "Ti si LLM backend za Dograh voice call. Odgovaraj kao prirodan sagovornik, "
        "kratko, srpskom latinicom osim ako korisnik traži drugačije. "
        "Ne prikazuj reasoning, chain-of-thought, tool logove, markdown tabelu, niti <think> blokove. "
        "Vrati samo finalni odgovor koji treba izgovoriti."
    )
    parts = [guard, ""]
    for msg in messages:
        role = str(msg.get("role") or "user").upper()
        content = msg.get("content")
        if isinstance(content, list):
            content = "\n".join(
                str(item.get("text") if isinstance(item, dict) and "text" in item else item)
                for item in content
            )
        content = str(content or "").strip()
        if content:
            parts.append(f"{role}: {content}")
    parts.append("ASSISTANT:")
    return "\n".join(parts).strip() + "\n"


def codex_chat(req: dict[str, Any]) -> dict[str, Any]:
    model = req.get("model") or DEFAULT_LLM_MODEL
    prompt = build_codex_prompt(req)
    prompt_b64 = base64.b64encode(prompt.encode("utf-8")).decode("ascii")
    started = time.perf_counter()
    run_id = uuid.uuid4().hex
    prompt_file = shlex.quote(f"/tmp/dograh-codex-{run_id}.prompt")
    out_file = shlex.quote(f"/tmp/dograh-codex-{run_id}.out")
    log_file = shlex.quote(f"/tmp/dograh-codex-{run_id}.log")
    codex_bin = shlex.quote(CODEX_BIN)
    codex_home = shlex.quote(CODEX_HOME)
    model_q = shlex.quote(str(model))
    command = "\n".join(
        [
            "set -euo pipefail",
            f"export CODEX_HOME={codex_home}",
            f"printf %s {shlex.quote(prompt_b64)} | base64 -d > {prompt_file}",
            (
                f"{codex_bin} exec --ephemeral --ignore-user-config --ignore-rules "
                f"--skip-git-repo-check -C /tmp -m {model_q} -s read-only "
                f"-o {out_file} < {prompt_file} > {log_file} 2>&1"
            ),
            f"python3 - {out_file} {log_file} <<'PY'",
            "import json, pathlib, sys",
            "out = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8', errors='replace')",
            "log = pathlib.Path(sys.argv[2]).read_text(encoding='utf-8', errors='replace')",
            "print(json.dumps({'text': out, 'log_tail': log[-4000:]}, ensure_ascii=False))",
            "PY",
        ]
    )
    proc = subprocess.run(
        ["wsl.exe", "bash", "-lc", command],
        cwd=str(ROOT),
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        timeout=CODEX_TIMEOUT,
    )
    combined = "\n".join(p for p in [proc.stdout, proc.stderr] if p)
    if proc.returncode != 0:
        raise RuntimeError(f"Codex OAuth failed code={proc.returncode}: {combined[-3000:]}")
    payload = None
    for line in reversed((proc.stdout or "").splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            payload = json.loads(line)
            break
    if not payload:
        raise RuntimeError(f"Codex OAuth invalid response: {combined[-3000:]}")
    text = strip_thinking(str(payload.get("text") or ""))
    if not text:
        raise RuntimeError(f"Codex OAuth returned empty response: {str(payload.get('log_tail') or '')[-2000:]}")
    log(f"llm ok provider=codex model={model} stream=false chars={len(text)} seconds={time.perf_counter()-started:.2f}")
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": model,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


def build_openai_payload(req: dict[str, Any], *, stream: bool = False) -> dict[str, Any]:
    messages = list(req.get("messages") or [])
    guard = (
        "Ti si LLM backend za Dograh voice call. Odgovaraj kratko, prirodno, "
        "srpskom latinicom osim ako korisnik traži drugačije. Ne prikazuj reasoning, "
        "chain-of-thought, tool logove, markdown tabelu, niti <think> blokove."
    )
    if messages and messages[0].get("role") == "system":
        messages[0] = {**messages[0], "content": f"{guard}\n\n{messages[0].get('content', '')}"}
    else:
        messages.insert(0, {"role": "system", "content": guard})

    model = str(req.get("model") or DEFAULT_LLM_MODEL)
    max_tokens = req.get("max_completion_tokens") or req.get("max_tokens") or 256
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": stream,
        "max_completion_tokens": int(max_tokens),
    }
    # Reasoning-capable OpenAI models can spend budget on hidden reasoning unless bounded.
    # Keep voice answers thoughtful enough but still fast.
    if (model.startswith("gpt-5") or model.startswith("gpt-realtime")) and OPENAI_REASONING_EFFORT:
        payload["reasoning_effort"] = OPENAI_REASONING_EFFORT

    # GPT-5 chat models only accept the default temperature. Avoid forwarding Dograh's
    # low-temperature defaults, which can make OpenAI reject the request.
    if not model.startswith("gpt-5"):
        if "temperature" in req and req["temperature"] is not None:
            payload["temperature"] = req["temperature"]
        if "top_p" in req and req["top_p"] is not None:
            payload["top_p"] = req["top_p"]
    return payload


def openai_realtime_chat(req: dict[str, Any]) -> dict[str, Any]:
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not set for Dograh OpenAI Realtime bridge mode")
    try:
        import websocket
    except ImportError as exc:
        raise RuntimeError("websocket-client is required for gpt-realtime bridge mode") from exc

    model = str(req.get("model") or DEFAULT_LLM_MODEL)
    max_tokens = int(req.get("max_completion_tokens") or req.get("max_tokens") or 256)
    max_tokens = max(16, min(max_tokens, int(os.environ.get("DOGRAH_OPENAI_MAX_OUTPUT_TOKENS", "256"))))
    guard = (
        "Ti si LLM backend za Dograh voice call. Odgovaraj kratko, prirodno, "
        "srpskom latinicom osim ako korisnik traži drugačije. Ne prikazuj reasoning, "
        "chain-of-thought, tool logove, markdown tabelu, niti <think> blokove. "
        "Vrati samo finalni tekst koji treba izgovoriti."
    )

    instructions = [guard]
    turns: list[str] = []
    for msg in list(req.get("messages") or []):
        role = str(msg.get("role") or "user").lower()
        content = msg.get("content")
        if isinstance(content, list):
            content = "\n".join(
                str(item.get("text") if isinstance(item, dict) and "text" in item else item)
                for item in content
            )
        text = str(content or "").strip()
        if not text:
            continue
        if role == "system":
            instructions.append(text)
        else:
            turns.append(f"{role.upper()}: {text}")
    if not turns:
        turns.append("USER: Odgovori kratko.")
    input_text = "\n\n".join(turns)

    url = os.environ.get("OPENAI_REALTIME_URL", "wss://api.openai.com/v1/realtime").rstrip("/")
    url = f"{url}?model={urllib.parse.quote(model)}"
    headers = [
        "Authorization: " + "Bearer " + OPENAI_API_KEY,
        "OpenAI-Safety-Identifier: dograh-local-voice",
    ]
    started = time.perf_counter()
    ws = websocket.create_connection(url, header=headers, timeout=OPENAI_TIMEOUT)
    chunks: list[str] = []
    done_text = ""
    try:
        ws.settimeout(OPENAI_TIMEOUT)
        ws.send(json.dumps({
            "type": "session.update",
            "session": {
                "type": "realtime",
                "instructions": "\n\n".join(instructions),
                "output_modalities": ["text"],
            },
        }, ensure_ascii=False))
        ws.send(json.dumps({
            "type": "conversation.item.create",
            "item": {
                "type": "message",
                "role": "user",
                "content": [{"type": "input_text", "text": input_text}],
            },
        }, ensure_ascii=False))
        ws.send(json.dumps({
            "type": "response.create",
            "response": {
                "output_modalities": ["text"],
                "instructions": "Odgovori samo finalnim tekstom za voice call.",
                "max_output_tokens": max_tokens,
            },
        }, ensure_ascii=False))

        deadline = time.perf_counter() + OPENAI_TIMEOUT
        while time.perf_counter() < deadline:
            event = json.loads(ws.recv())
            typ = event.get("type")
            if typ == "error":
                raise RuntimeError(f"OpenAI Realtime error: {json.dumps(event.get('error') or event, ensure_ascii=False)[:1500]}")
            if typ == "response.output_text.delta":
                delta = event.get("delta")
                if isinstance(delta, str):
                    chunks.append(delta)
            elif typ == "response.output_text.done":
                text = event.get("text")
                if isinstance(text, str):
                    done_text = text
            elif typ == "response.done":
                if not done_text:
                    for item in (((event.get("response") or {}).get("output")) or []):
                        for part in item.get("content") or []:
                            if part.get("type") == "output_text" and isinstance(part.get("text"), str):
                                done_text += part["text"]
                break
        else:
            raise RuntimeError("OpenAI Realtime timed out waiting for response.done")
    finally:
        try:
            ws.close()
        except Exception:
            pass

    text = strip_thinking(done_text or "".join(chunks))
    if not text:
        raise RuntimeError("OpenAI Realtime returned empty text")
    log(f"llm ok provider=openai-realtime model={model} chars={len(text)} seconds={time.perf_counter()-started:.2f}")
    return {
        "id": f"chatcmpl-{uuid.uuid4().hex}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": model,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


def openai_chat(req: dict[str, Any]) -> dict[str, Any]:
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not set for Dograh OpenAI bridge mode")
    model = str(req.get("model") or DEFAULT_LLM_MODEL)
    if model.startswith("gpt-realtime"):
        return openai_realtime_chat(req)
    payload = build_openai_payload(req, stream=False)
    started = time.perf_counter()
    http_req = urllib.request.Request(
        f"{OPENAI_BASE_URL}/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OPENAI_API_KEY}",
        },
    )
    try:
        with urllib.request.urlopen(http_req, timeout=OPENAI_TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[-2000:]
        raise RuntimeError(f"OpenAI failed status={exc.code}: {body}") from exc
    choice = (data.get("choices") or [{}])[0]
    text = strip_thinking(((choice.get("message") or {}).get("content") or ""))
    if not text:
        raise RuntimeError(f"OpenAI returned empty response finish={choice.get('finish_reason')} usage={data.get('usage')}")
    log(f"llm ok provider=openai model={model} stream=false chars={len(text)} seconds={time.perf_counter()-started:.2f}")
    return {
        "id": data.get("id") or f"chatcmpl-{uuid.uuid4().hex}",
        "object": data.get("object") or "chat.completion",
        "created": data.get("created") or int(time.time()),
        "model": data.get("model") or model,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": choice.get("finish_reason") or "stop"}],
        "usage": data.get("usage") or {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
    }


def llm_chat(req: dict[str, Any]) -> dict[str, Any]:
    if LLM_PROVIDER == "codex":
        return codex_chat(req)
    if LLM_PROVIDER == "openai":
        return openai_chat(req)
    return ollama_chat(req)


class Handler(BaseHTTPRequestHandler):
    server_version = "DograhLocalVoiceBridge/0.1"

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, status: int, content_type: str, data: bytes) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_sse_headers(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()

    def _write_sse(self, payload: dict[str, Any] | str) -> None:
        if isinstance(payload, str):
            data = payload
        else:
            data = json.dumps(payload, ensure_ascii=False)
        self.wfile.write(f"data: {data}\n\n".encode("utf-8"))
        self.wfile.flush()

    def do_GET(self) -> None:
        if self.path in {"/", "/health", "/v1/models"}:
            self._send_json(200, {
                "ok": True,
                "service": "dograh-local-voice-bridge",
                "llm": {
                    "provider": LLM_PROVIDER,
                    "model": DEFAULT_LLM_MODEL,
                    "think": False,
                    "base_url": OLLAMA_URL if LLM_PROVIDER == "ollama" else OPENAI_BASE_URL if LLM_PROVIDER == "openai" else None,
                    "codex_home": CODEX_HOME if LLM_PROVIDER == "codex" else None,
                },
                "tts": {"provider": TTS_BACKEND, "language": OMNIVOICE_LANGUAGE if TTS_BACKEND != "edge" else "Serbian", "speed": DEFAULT_SPEED, "voice": EDGE_TTS_VOICE if TTS_BACKEND == "edge" else "omnivoice"},
                "stt": {
                    "provider": "localflow-whisper",
                    "model": STT_MODEL_ID,
                    "whisper_model": os.environ.get("LOCALFLOW_WHISPER_MODEL", "large-v3"),
                    "language": os.environ.get("LOCALFLOW_WHISPER_LANGUAGE", "sr"),
                    "beam_size": int(os.environ.get("LOCALFLOW_WHISPER_BEAM_SIZE", "1")),
                },
                "data": [
                    {"id": DEFAULT_LLM_MODEL, "object": "model", "owned_by": LLM_PROVIDER},
                    {"id": STT_MODEL_ID, "object": "model", "owned_by": "localflow-whisper"},
                    {"id": "omnivoice-serbian", "object": "model", "owned_by": "omnivoice"},
                ],
            })
            return
        self._send_json(404, {"error": "not found"})

    def do_POST(self) -> None:
        try:
            if self.path.rstrip("/") == "/v1/chat/completions":
                raw = self.rfile.read(int(self.headers.get("Content-Length", "0") or "0"))
                req = json.loads(raw.decode("utf-8") if raw else "{}")
                model = req.get("model") or DEFAULT_LLM_MODEL
                if bool(req.get("stream")):
                    self._send_sse_headers()
                    chunk_id = f"chatcmpl-{uuid.uuid4().hex}"
                    if LLM_PROVIDER in {"codex", "openai"}:
                        result = llm_chat({**req, "stream": False})
                        content = ((result.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
                        if content:
                            self._write_sse({
                                "id": chunk_id,
                                "object": "chat.completion.chunk",
                                "created": int(time.time()),
                                "model": model,
                                "choices": [{"index": 0, "delta": {"content": content}, "finish_reason": None}],
                            })
                        self._write_sse({
                            "id": chunk_id,
                            "object": "chat.completion.chunk",
                            "created": int(time.time()),
                            "model": model,
                            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                        })
                        self._write_sse("[DONE]")
                        self.close_connection = True
                        return
                    # Voice safety: do not stream raw Ollama chunks because thinking-capable
                    # models can leak partial <think> content before the closing tag arrives.
                    # Generate once with think=False, strip reasoning, then emit a single SSE chunk.
                    result = llm_chat({**req, "stream": False})
                    content = ((result.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
                    if content:
                        self._write_sse({
                            "id": chunk_id,
                            "object": "chat.completion.chunk",
                            "created": int(time.time()),
                            "model": model,
                            "choices": [{"index": 0, "delta": {"content": content}, "finish_reason": None}],
                        })
                    self._write_sse({
                        "id": chunk_id,
                        "object": "chat.completion.chunk",
                        "created": int(time.time()),
                        "model": model,
                        "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                    })
                    self._write_sse("[DONE]")
                    self.close_connection = True
                    log(f"llm ok provider=ollama model={model} stream=sanitized chars={len(content)}")
                    return
                self._send_json(200, llm_chat(req))
                return

            if self.path.rstrip("/") == "/v1/audio/speech":
                raw = self.rfile.read(int(self.headers.get("Content-Length", "0") or "0"))
                req = json.loads(raw.decode("utf-8") if raw else "{}")
                text = str(req.get("input") or req.get("text") or "")
                speed = float(req.get("speed") or DEFAULT_SPEED)
                response_format = str(req.get("response_format") or "pcm").strip().lower()
                if TTS_BACKEND == "edge":
                    audio, content_type = synthesize_edge_tts(text, speed, response_format=response_format)
                    self._send_bytes(200, content_type, audio)
                else:
                    wav = synthesize_omnivoice(text, speed)
                    if response_format == "pcm":
                        self._send_bytes(200, "audio/pcm", wav_bytes_to_pcm(wav))
                    else:
                        self._send_bytes(200, "audio/wav", wav)
                return

            if self.path.rstrip("/") == "/v1/audio/transcriptions":
                form = cgi.FieldStorage(fp=self.rfile, headers=self.headers, environ={"REQUEST_METHOD": "POST"})
                file_item = form["file"] if "file" in form else None
                if file_item is None:
                    raise ValueError("missing multipart field: file")
                data = file_item.file.read()
                filename = getattr(file_item, "filename", "audio.wav") or "audio.wav"
                suffix = Path(filename).suffix or ".wav"
                language = form.getfirst("language") or os.environ.get("LOCALFLOW_WHISPER_LANGUAGE", "sr")
                result = transcribe_localflow(data, suffix=suffix, language=language)
                self._send_json(200, {
                    "text": result.get("text", ""),
                    "language": result.get("language", language),
                    "duration": result.get("duration"),
                    "segments": result.get("segments", []),
                })
                return
            self._send_json(404, {"error": "not found"})
        except Exception as exc:
            log(f"ERROR {self.path}: {exc}")
            self._send_json(500, {"error": str(exc)})

    def log_message(self, fmt: str, *args: Any) -> None:
        log("http " + fmt % args)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("LOCALFLOW_WHISPER_LANGUAGE", "sr")
    os.environ.setdefault("LOCALFLOW_WHISPER_MODEL", "large-v3")
    os.environ.setdefault("LOCALFLOW_OUTPUT_LANGUAGE", "Serbian Latin")
    os.environ.setdefault("LOCALFLOW_ALLOW_CPU_FALLBACK", "1")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    log(f"ready host={HOST} port={PORT} llm_provider={LLM_PROVIDER} llm={DEFAULT_LLM_MODEL} ollama={OLLAMA_URL} codex_home={CODEX_HOME if LLM_PROVIDER == 'codex' else '-'} think=false tts={TTS_BACKEND} edge_voice={EDGE_TTS_VOICE if TTS_BACKEND == 'edge' else '-'} stt={STT_MODEL_ID} whisper={os.environ.get('LOCALFLOW_WHISPER_MODEL', 'large-v3')} beam={os.environ.get('LOCALFLOW_WHISPER_BEAM_SIZE', '1')}")
    warm_voice_backends()
    server.serve_forever()


def _silence_wav_bytes(seconds: float = 0.4, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(seconds * sample_rate))
    return buf.getvalue()


def synthesize_current_tts_for_warmup() -> None:
    if TTS_BACKEND == "edge":
        synthesize_edge_tts(TTS_KEEPALIVE_TEXT, DEFAULT_SPEED, response_format="pcm")
    else:
        synthesize_omnivoice(TTS_KEEPALIVE_TEXT, DEFAULT_SPEED)
    cleanup_old_tts_artifacts()


def start_tts_keepalive() -> None:
    if TTS_KEEPALIVE_SECONDS <= 0:
        log("tts keepalive disabled")
        return

    def _run() -> None:
        while True:
            time.sleep(TTS_KEEPALIVE_SECONDS)
            try:
                started = time.perf_counter()
                synthesize_current_tts_for_warmup()
                log(f"keepalive tts ok backend={TTS_BACKEND} seconds={time.perf_counter()-started:.2f} interval={TTS_KEEPALIVE_SECONDS}s")
            except Exception as exc:
                log(f"keepalive tts failed {type(exc).__name__}: {exc}")

    threading.Thread(target=_run, name="dograh-tts-keepalive", daemon=True).start()
    log(f"tts keepalive started backend={TTS_BACKEND} interval={TTS_KEEPALIVE_SECONDS}s")


def warm_voice_backends() -> None:
    def _run() -> None:
        try:
            started = time.perf_counter()
            if LLM_PROVIDER == "ollama":
                warm_req = {
                    "model": DEFAULT_LLM_MODEL,
                    "messages": [
                        {"role": "user", "content": "Reci samo: spremna."},
                    ],
                    "temperature": 0,
                    "max_tokens": 8,
                }
                result = ollama_chat(warm_req)
                text = (((result.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
                log(f"warmup llm ok provider=ollama model={DEFAULT_LLM_MODEL} reply={text!r} seconds={time.perf_counter()-started:.2f}")
            else:
                log(f"warmup llm skipped provider={LLM_PROVIDER}")
        except Exception as exc:
            log(f"warmup llm failed {type(exc).__name__}: {exc}")
        try:
            started = time.perf_counter()
            synthesize_current_tts_for_warmup()
            log(f"warmup tts ok seconds={time.perf_counter()-started:.2f}")
        except Exception as exc:
            log(f"warmup tts failed {type(exc).__name__}: {exc}")
        try:
            started = time.perf_counter()
            transcribe_localflow(_silence_wav_bytes(), suffix=".wav", language=os.environ.get("LOCALFLOW_WHISPER_LANGUAGE", "sr"))
            log(f"warmup stt ok seconds={time.perf_counter()-started:.2f}")
        except Exception as exc:
            log(f"warmup stt failed {type(exc).__name__}: {exc}")
        start_tts_keepalive()

    threading.Thread(target=_run, name="dograh-voice-warmup", daemon=True).start()


if __name__ == "__main__":
    main()
