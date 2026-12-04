#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != Darwin ]]; then
  echo "This installer is for macOS." >&2
  exit 1
fi

uv_bin="$(command -v uv || true)"
if [[ -z "$uv_bin" && -x runtime/tools/uv ]]; then uv_bin="$PWD/runtime/tools/uv"; fi
if [[ -z "$uv_bin" ]]; then
  echo "Install uv or add its executable to PATH before running this script." >&2
  exit 1
fi

app_dir="${LOCALFLOW_APPLICATIONS_DIR:-$HOME/Applications}"
data_dir="$HOME/Library/Application Support/LocalFlow/runtime"

npm ci
mkdir -p runtime/tools
if [[ "$uv_bin" != "$PWD/runtime/tools/uv" ]]; then
  cp "$uv_bin" runtime/tools/uv
fi
swiftc -O scripts/macos-input.swift -o runtime/tools/localflow-input
PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/browsers" node node_modules/playwright/cli.js install chromium
npm run build:release
node node_modules/electron-builder/cli.js --config build/macos-release.cjs --mac --dir --publish never

mkdir -p "$data_dir" "$app_dir"
"$uv_bin" venv --allow-existing --python 3.11 "$data_dir/.venv"
"$uv_bin" pip install --python "$data_dir/.venv/bin/python" -r backend/requirements.txt
bash scripts/enable-whisper-single-pass-macos.sh "$data_dir/.venv/bin/python"

case "$(uname -m)" in
  arm64) build_dir=mac-arm64 ;;
  x86_64) build_dir=mac ;;
esac
source_app="release/macos/$build_dir/LocalFlow.app"
target_app="$app_dir/LocalFlow.app"
if pgrep -f "^$target_app/Contents/MacOS/LocalFlow" >/dev/null; then
  echo "Quit LocalFlow before updating the installed app." >&2
  exit 1
fi
staging="$(mktemp -d "$app_dir/.localflow-install.XXXXXX")"
trap 'rmdir "$staging" 2>/dev/null || true' EXIT
ditto "$source_app" "$staging/LocalFlow.app"
codesign --verify --deep --strict "$staging/LocalFlow.app"
if [[ -e "$target_app" ]]; then mv "$target_app" "$staging/previous.app"; fi
if ! mv "$staging/LocalFlow.app" "$target_app"; then
  if [[ -e "$staging/previous.app" ]]; then mv "$staging/previous.app" "$target_app"; fi
  exit 1
fi
if [[ -e "$staging/previous.app" ]]; then rm -rf "$staging/previous.app"; fi
open "$target_app"
