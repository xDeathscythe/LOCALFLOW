#!/bin/bash
# Builds LocalFlow.app from this checkout and installs it in ~/Applications
# (or $LOCALFLOW_APPLICATIONS_DIR). Python and the Whisper/voice models live in the profile,
# ~/Library/Application Support/LocalFlow, the same folder the earlier macOS app used.
# Packaging selects the single Apple Development identity or uses LOCALFLOW_CODESIGN_IDENTITY.
# Keep the same identity across updates for Microphone, Accessibility and Input Monitoring.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != Darwin ]]; then
  echo "This installer is for macOS." >&2
  exit 1
fi
export PATH="$PWD/.local-tools/bin:$HOME/.cargo/bin:$PATH"
for tool in node npm cargo swiftc; do
  if ! command -v "$tool" >/dev/null; then
    echo "Missing $tool. Install Node 24, Rust (rustup) and the Xcode Command Line Tools." >&2
    exit 1
  fi
done

uv_bin="$(command -v uv || true)"
if [[ -z "$uv_bin" && -x runtime/tools/uv ]]; then uv_bin="$PWD/runtime/tools/uv"; fi
if [[ -z "$uv_bin" ]]; then
  echo "Install uv or add its executable to PATH before running this script." >&2
  exit 1
fi

app_dir="${LOCALFLOW_APPLICATIONS_DIR:-$HOME/Applications}"
data_dir="${LOCALFLOW_USER_DATA:-$HOME/Library/Application Support/LocalFlow}/runtime"
target_app="$app_dir/LocalFlow.app"
version="$(node -p "require('./package.json').version")"
source_app="release/LocalFlow-$version-macOS-$(node -p process.arch)/LocalFlow.app"

if [[ "${LOCALFLOW_SKIP_NPM_CI:-}" != 1 ]]; then npm ci; fi
mkdir -p runtime/tools
if [[ "$uv_bin" != "$PWD/runtime/tools/uv" ]]; then cp "$uv_bin" runtime/tools/uv; fi
PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/browsers" node node_modules/playwright/cli.js install chromium-headless-shell ffmpeg
npm run runtime:native
node scripts/stage-dependency-notices.cjs
npx tauri build --no-bundle
node scripts/package-macos.cjs

# Every macOS LocalFlow build uses the same profile and Python environment.
if pgrep -f "/LocalFlow.app/Contents/MacOS/LocalFlow" >/dev/null; then
  echo "Built $source_app. Quit LocalFlow (also the earlier macOS version) and run this script again to install it." >&2
  exit 1
fi

mkdir -p "$data_dir" "$app_dir"
"$uv_bin" venv --allow-existing --python 3.11 "$data_dir/.venv"
"$uv_bin" pip install --python "$data_dir/.venv/bin/python" -r backend/requirements.txt
bash scripts/enable-whisper-single-pass-macos.sh "$data_dir/.venv/bin/python"

staging="$(mktemp -d "$app_dir/.localflow-install.XXXXXX")"
trap 'rmdir "$staging" 2>/dev/null || true' EXIT
ditto "$source_app" "$staging/LocalFlow.app"
codesign --verify --deep --strict "$staging/LocalFlow.app"
# Verify the staged copy against the previous app's requirement before replacing it.
if [[ -e "$target_app" ]]; then
  previous_rule="$(codesign -d -r- "$target_app" 2>/dev/null | sed -n 's/^designated => //p' || true)"
  if [[ -n "$previous_rule" ]] && ! codesign --verify -R="$previous_rule" "$staging/LocalFlow.app" 2>/dev/null; then
    echo "The signing identity changed. Check Settings → Dictation and renew any blocked permissions." >&2
  fi
fi
if [[ -e "$target_app" ]]; then mv "$target_app" "$staging/previous.app"; fi
if ! mv "$staging/LocalFlow.app" "$target_app"; then
  if [[ -e "$staging/previous.app" ]]; then mv "$staging/previous.app" "$target_app"; fi
  exit 1
fi
if [[ -e "$staging/previous.app" ]]; then rm -rf "$staging/previous.app"; fi
echo "Installed $target_app"
if [[ "${LOCALFLOW_NO_OPEN:-}" != 1 ]]; then open "$target_app"; fi
