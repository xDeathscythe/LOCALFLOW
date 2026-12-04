#!/bin/bash
set -euo pipefail
resources="$1"
root="$2"
selected="${3:-}"
uv="$resources/runtime/tools/uv"
manifest="$resources/tts/manifest.json"
engines=(piper xtts omnivoice)
if [[ -n "$selected" ]]; then engines=("$selected"); fi

for engine in "${engines[@]}"; do
  case "$engine" in
    piper|xtts|omnivoice) ;;
    *) echo "Unknown voice engine: $engine" >&2; exit 1 ;;
  esac
  case "$engine" in
    xtts) reference=hermes-reference.wav; custom_reference="${LOCALFLOW_XTTS_REFERENCE_AUDIO:-}" ;;
    omnivoice) reference=telegram_audio_5212538fe527_mono24k.wav; custom_reference="${LOCALFLOW_OMNIVOICE_REFERENCE_AUDIO:-}" ;;
  esac
  if [[ "$engine" != piper && ! -f "${custom_reference:-$root/shared/refs/$reference}" ]]; then
    if [[ -n "$custom_reference" || ! -f "$resources/assets/tts/refs/$reference" ]]; then
      echo "$engine needs a voice reference WAV. Provide $root/shared/refs/$reference or configure its reference audio path." >&2
      exit 1
    fi
    mkdir -p "$root/shared/refs"
    cp "$resources/assets/tts/refs/$reference" "$root/shared/refs/$reference"
  fi
  environment="$root/$engine/.venv"
  mkdir -p "$root/$engine"
  "$uv" venv --allow-existing --python 3.11 "$environment"
  if [[ "$engine" == piper ]]; then
    "$uv" pip install --python "$environment/bin/python" -r "$resources/tts/requirements/piper.txt"
  else
    grep -vE '^(--.*index-url|torch(audio)?==)' "$resources/tts/requirements/$engine.txt" > "$root/$engine/requirements-macos.txt"
    "$uv" pip install --python "$environment/bin/python" 'torch==2.8.0' 'torchaudio==2.8.0' -r "$root/$engine/requirements-macos.txt"
  fi
  "$environment/bin/python" "$resources/scripts/prepare-tts-models.py" --engine "$engine" --root "$root" --manifest "$manifest"
done
