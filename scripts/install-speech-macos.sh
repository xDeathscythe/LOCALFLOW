#!/bin/bash
# Install into the selected runtime only. A missing Metal wheel must not block CPU use.
set -euo pipefail
cd "$(dirname "$0")/.."
uv_bin="$1"
python="$2"
"$uv_bin" pip install --python "$python" -r backend/requirements.txt
bash scripts/enable-whisper-single-pass-macos.sh "$python"
if "$python" -c 'import sys; sys.path.insert(0,"backend"); from whisper_runtime import use_metal; sys.exit(not use_metal("auto","auto",1))'; then
  "$uv_bin" pip install --python "$python" 'mlx==0.33.0' || echo "Metal unavailable. Whisper will use the CPU." >&2
fi
