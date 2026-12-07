#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(uname -s)" != Darwin ]]; then
  echo "This installer is for macOS." >&2
  exit 1
fi

app_dir="${LOCALFLOW_APPLICATIONS_DIR:-$HOME/Applications}"
if [[ -z "${LOCALFLOW_APPLICATIONS_DIR:-}" && -d /Applications/LocalFlow.app ]]; then
  app_dir=/Applications
fi
target_app="$app_dir/LocalFlow.app"
check_app_closed() {
  if ps -axwwo comm= | grep -Fx "$target_app/Contents/MacOS/LocalFlow" >/dev/null; then
    echo "Quit LocalFlow before updating the installed app." >&2
    exit 1
  fi
}
check_app_closed

bash scripts/build-macos.sh dir
mkdir -p "$app_dir"
case "$(uname -m)" in
  arm64) build_dir=mac-arm64 ;;
  x86_64) build_dir=mac ;;
esac
source_app="release/macos/$build_dir/LocalFlow.app"
staging="$(mktemp -d "$app_dir/.localflow-install.XXXXXX")"
trap 'rmdir "$staging" 2>/dev/null || true' EXIT
ditto "$source_app" "$staging/LocalFlow.app"
codesign --verify --deep --strict "$staging/LocalFlow.app"
check_app_closed
if [[ -e "$target_app" ]]; then mv "$target_app" "$staging/previous.app"; fi
if ! mv "$staging/LocalFlow.app" "$target_app"; then
  if [[ -e "$staging/previous.app" ]]; then mv "$staging/previous.app" "$target_app"; fi
  exit 1
fi
if [[ -e "$staging/previous.app" ]]; then rm -rf "$staging/previous.app"; fi
open "$target_app"
