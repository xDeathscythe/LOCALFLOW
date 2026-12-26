# Local speech performance

Settings → Dictation → Runs on reports the warmed Whisper runtime. On Apple silicon with macOS 15 or newer the macOS installer adds [MLX](https://github.com/ml-explore/mlx) 0.33.0 (MIT). With automatic device and compute type and beam size 1, Whisper runs on the Apple GPU. Windows keeps CTranslate2 and CUDA where available. Intel Macs, older macOS, explicit device or precision settings and larger beams keep CTranslate2. Set `LOCALFLOW_WHISPER_DEVICE=cpu` before startup to compare.

The Metal adapter reads the floating-point WhisperSpec v3 tensors from the same CTranslate2 v6 files selected in Settings. It preserves the original tokenizer, language prompts, VAD, timestamp segmentation and per-stretch meeting logic. It uses float16, a 64-channel attention head and the selected model's layer count. No converted weights are saved. Unsupported files, an unavailable wheel or a failed GPU warmup fall back to CTranslate2. A failed Metal operation retries recognition once on CPU and keeps it warm. Cancellation aborts the request. Polishing and paste run once.

The worker warms at startup and reuses one selected model. The macOS installer still applies the single-pass faster-whisper patch. The first 30-second encoder window is reused for automatic language detection and decoding. MLX also shares that window's cross-attention keys and values. A detected echo of the language prompt can still trigger one unprompted retry. Meetings detect languages in 10-second windows and decode stretches up to 28 seconds. Parakeet and Canary use ONNX and split dictation longer than 20 seconds with Silero.

## Reproduce

Use a scratch profile with the models already downloaded. On macOS install the speech dependencies in a checkout virtual environment with `bash scripts/install-speech-macos.sh "$(command -v uv)" "$PWD/.venv/bin/python"`. The benchmark uses the system Samantha and Lana voices, writes only files and uses ffmpeg to adjust the tempo. Keep the same clips across runs. The files can also be replayed on Windows with the same npm script and `--clips` directory.

```sh
export LOCALFLOW_USER_DATA="$(mktemp -d)"
export LOCALFLOW_WHISPER_DOWNLOAD_ROOT="$PWD/models/whisper"
export HF_HOME="$LOCALFLOW_USER_DATA/hf"
clips="$LOCALFLOW_USER_DATA/clips"
LOCALFLOW_WHISPER_DEVICE=cpu npm run --silent bench:stt -- large-v3 --clips "$clips"
LOCALFLOW_WHISPER_DEVICE=auto npm run --silent bench:stt -- large-v3 --clips "$clips"
```

Supply a different model ID in place of `large-v3`. The ONNX runs require the int8 model and Silero files in the benchmark's Hugging Face cache. Canary uses the known source language (the app maps Serbian to Croatian). The other models use automatic language selection. The script reports startup through warmup, elapsed seconds from a completed WAV to raw text, detected language, segments, reference and hypothesis. Add load time to the first English 10 s result for cold latency. Worker process creation, microphone and clipboard I/O and optional online cleanup are outside this measurement. The default cleanup setting is off. The shortcut now stops recording on release, saving 450 ms separately on both platforms.

## Measurements

