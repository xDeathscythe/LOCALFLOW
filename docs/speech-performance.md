# Local speech performance

Settings → Dictation → **Runs on** shows the warmed Whisper device. On Apple silicon with macOS 15 or later, Small, Large v3 and Large v3 Turbo use [CTranslate2 Metal](https://github.com/OpenNMT/CTranslate2/releases/tag/v4.9.0) with automatic device and precision. CTranslate2's automatic device selection alone chooses the CPU on this Mac. The worker explicitly probes MPS and warms the GPU. The Mac installer pins 4.9.5 on supported systems and applies the existing single-pass faster-whisper patch. This uses the same model files, tokenizer, time offsets and language logic as Windows. No extra model download, conversion or new Python framework is needed.

Intel Macs, older macOS and unavailable Metal devices keep CPU inference. Windows keeps the existing CUDA/CPU selection. Explicit device and precision settings take precedence. A failed GPU warmup falls back to CPU. A failure during GPU inference releases the model and retries recognition once on CPU, before any cleanup or paste. Cancellation takes priority. The CPU model stays warm until the model changes or the worker exits. Startup and recording trigger warmup. The worker unloads after ten idle minutes.

## Reproduce

Use a scratch profile and the models already downloaded in Settings. For a checkout on macOS, prepare a Python 3.11 virtual environment with the same commands used by the installer. The benchmark uses the system Samantha and Lana voices, writes only files, and uses ffmpeg to adjust the tempo. Reuse the same WAVs on both paths. On Windows, copy the generated clips and use the same npm command with the Windows virtual environment and model path.

```sh
export LOCALFLOW_USER_DATA="$(mktemp -d)"
export LOCALFLOW_WHISPER_DOWNLOAD_ROOT="$PWD/models/whisper"
export HF_HOME="$LOCALFLOW_USER_DATA/hf"
uv venv --allow-existing --python 3.11 .venv
uv pip install --python .venv/bin/python -r backend/requirements.txt
bash scripts/enable-whisper-single-pass-macos.sh "$PWD/.venv/bin/python"
clips="$LOCALFLOW_USER_DATA/clips"
LOCALFLOW_WHISPER_DEVICE=cpu npm run --silent bench:stt -- large-v3 --clips "$clips"
LOCALFLOW_WHISPER_DEVICE=auto npm run --silent bench:stt -- large-v3 --clips "$clips"
```

Use `--seconds 10` for a short run. Substitute `base`, `small`, `large-v3-turbo`, `nemo-parakeet-tdt-0.6b-v3` or `nemo-canary-1b-v2` to compare models. The ONNX runs need the int8 model and Silero files in the scratch Hugging Face cache. Canary gets the known source language through the app's English and Serbian-to-Croatian mapping. The other models use automatic detection. Use `--language sr-en` for bilingual Whisper.

## Measurements

On this M1 Pro (16 GB, macOS 27.2), the final sequential replay after the UI build measured **6.13 → 2.56 s in English and 9.37 → 3.00 s in Croatian** for 10 s of audio with Large v3. CPU used the checkout's previous CTranslate2 4.9.1 and automatic selection used 4.9.5 Metal. Both returned the reference text exactly. Warmup took 13.0 → 5.1 s, giving about 19.1 → 7.7 s cold for English. Small met the one-second target. The default stays Large v3 to preserve accuracy.

The full sweep below uses the LocalFlow 0.5.1 worker and CTranslate2 4.9.5 for both Whisper paths. Each pair is **English / Croatian** in seconds from a completed WAV to raw text. Load includes lazy imports, model initialization and warmup. Cold includes load plus the first English 10 s transcription. The benchmark excludes process creation, microphone and clipboard I/O and optional online cleanup, which defaults to off. Releasing the shortcut now stops capture immediately, removing another 450 ms on both desktops. The paste test uses simulated audio and clipboard calls.

ONNX load ends when the model opens, so the first English clip can include lazy initialization. The full sweep ran on a shared machine. CPU contention particularly affected Large v3 at 10 and 60 s. These single observations vary with machine load. Peak is the macOS process memory footprint in decimal GB from `/usr/bin/time -l`.

| Model and path | Load | Cold EN 10 | Warm 5 | Warm 10 | Warm 15 | Warm 60 | Peak GB | Word edits EN / HR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Large v3 CPU | 11.36 | 35.60 | 4.72 / 5.01 | 24.24 / 14.48 | 5.94 / 14.43 | 122.67 / 108.29 | 3.58 | 2 / 6 |
| Large v3 Metal | 11.19 | 13.86 | 2.22 / 2.65 | 2.67 / 3.28 | 3.30 / 3.96 | 11.44 / 19.49 | 4.17 | 2 / 6 |
| Turbo CPU | 10.35 | 14.68 | 3.81 / 3.51 | 4.33 / 4.69 | 3.67 / 4.19 | 17.88 / 20.85 | 2.28 | 2 / 9 |
| Turbo Metal | 3.55 | 5.03 | 1.45 / 1.52 | 1.48 / 1.67 | 1.58 / 1.74 | 5.10 / 5.34 | 2.83 | 2 / 9 |
| Small CPU | 1.66 | 3.72 | 2.53 / 1.24 | 2.06 / 2.36 | 1.48 / 2.69 | 5.66 / 11.99 | 1.01 | 2 / 33 |
| Small Metal | 1.06 | 1.65 | 0.42 / 0.50 | 0.59 / 0.78 | 0.66 / 0.90 | 3.28 / 3.95 | 1.29 | 2 / 29 |
| Base CPU | 4.40 | 5.86 | 0.66 / 0.73 | 1.46 / 3.75 | 1.41 / 2.20 | 5.90 / 2.63 | 0.51 | 4 / 61 |
| Base Metal trial | 0.73 | 0.99 | 0.18 / 0.24 | 0.26 / 0.31 | 0.43 / 0.50 | 1.15 / 2.20 | 0.66 | 4 / 62 |
| Parakeet ONNX unchanged | 5.64 | 7.13 | 0.46 / 0.46 | 1.49 / 0.91 | 2.76 / 2.75 | 11.63 / 5.04 | 6.33 | 4 / 7 |
| Canary ONNX unchanged | 4.80 | 8.53 | 2.48 / 1.10 | 3.73 / 2.15 | 1.53 / 1.64 | 4.64 / 7.71 | 2.17 | 1 / 0 |

Word edits compare the actual output with 171 English and 131 Croatian reference words. Case and punctuation are ignored. Accents, substitutions, insertions, deletions and number formatting count. Clips reuse sentences, so this is a small regression check. It cannot establish accuracy for native Serbian speakers, noisy microphones or all accents.

* Large v3 and Turbo each returned byte-for-byte identical text on CPU and Metal for all eight clips. Large v3 transcribed both 10 s clips exactly, including “Molim te ponesi plavu bilježnicu i bocu vode.”
* Small differed only on the two minute-long clips. Croatian improved by four edits overall. Both paths misidentified the shortest Croatian sample as Polish.
* Base **stays on CPU**. The 10 s Croatian clip rose from six errors to nine with both float16 and float32 Metal. Even int8_float32 made eight errors. CPU avoids that regression. Explicit `LOCALFLOW_WHISPER_DEVICE=mps` and `LOCALFLOW_WHISPER_COMPUTE_TYPE=float16` reproduce the trial.
* A separate 21 s Large v3 meeting with a pause between languages produced four timestamped segments in the correct order, two English and two Croatian. The Serbian + English option also completed a beam-three decode on Metal.

## Where time goes

In the final 10 s English replay, audio decoding took 35 → 37 ms and VAD took 26 → 30 ms. The single encoder call fell from 3.62 to 1.00 s. Token generation fell from 2.00 to 1.29 s. On Croatian, encoding fell from 3.19 to 0.98 s and generation from 5.54 to 1.80 s. These are timings around the Python calls, including synchronization. GPU token generation alone still exceeds one second.

Whisper uses beam one, temperature zero, no initial prompt, no previous-text conditioning and 400 ms of VAD padding for ordinary dictation. The patched Mac runtime shares the first 30 s encoder window between language detection and decoding. Serbian + English keeps beam three or higher and scores the alternative language only for uncertain stretches. Meetings detect in windows of up to 10 s and decode up to 28 s per stretch. The ONNX paths use Silero to split recordings over 20 s.

In a preliminary CPU sweep of the English 10 s clip with the earlier prompted decoder, four threads took 5.70 s and eight took 7.11 s. At four threads, turning off VAD took 13.21 s and beam three took 12.45 s. These were separate runs under varying load and all returned the same words. We kept VAD, the runtime thread defaults and the Windows decoding parameters. The final worker uses the prompt-free decoder.

## Backend choice

* [CTranslate2](https://github.com/OpenNMT/CTranslate2) (MIT) already ships with faster-whisper. Its experimental Metal backend handles beam search, timestamp tokens and per-stretch language probabilities. The worker still checks cancellation between segments and keeps a single selected model.
* A [MLX](https://github.com/ml-explore/mlx) prototype (MIT, about 258 MB installed) read the existing weights with a custom greedy decoder. In an earlier prompted Large v3 trial it took 3.51 / 3.20 s for 10 s, compared with 3.04 / 4.24 s on CTranslate2 Metal. Both made 1 / 7 edits over that earlier set. The MLX pilot peaked near 4.33 GB. Preserving bilingual beam search would require maintaining another decoder.
* [whisper.cpp](https://github.com/ggml-org/whisper.cpp#core-ml-support) (MIT) via pywhispercpp 1.5.3 on Metal took 0.18 / 0.21 s warm on Base alone, 12.52 s to initialize including first Metal compilation, and about 0.32 GB peak. The direct greedy test skipped LocalFlow VAD and made 0 / 9 edits on the 10 s pair. It requires GGML weights (148 MB for Base), a separate optional Core ML encoder for the Neural Engine, and a different timestamp and cancellation adapter. Large v3 was not tested with this engine.
* The existing [Parakeet](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) and [Canary](https://huggingface.co/nvidia/canary-1b-v2) models support Croatian and English. Neither lists Serbian. The int8 ONNX downloads are about 660 MB and 1.05 GB. ONNX Runtime assigned parts of Parakeet to Core ML on this Mac. onnx-asr 0.12 excludes Core ML for Canary's main network. Neither is a drop-in replacement for Whisper's bilingual decoder. Dedicated MLX conversions and Neural Engine utilization were not measured.
