#!/bin/bash
set -euo pipefail

# Use the pinned faster-whisper from LocalFlow's own Python environment.
patch_file="$(cd "$(dirname "$0")/../build" && pwd)/faster-whisper-1.2.1-single-pass.patch"
target="$("$1" - <<'PY'
from importlib.metadata import distribution

package = distribution("faster-whisper")
if package.version != "1.2.1":
    raise SystemExit(f"Expected faster-whisper 1.2.1, found {package.version}")
print(package.locate_file("faster_whisper/transcribe.py"))
PY
)"
if patch -CsRf -F 0 "$target" "$patch_file" >/dev/null 2>&1; then exit 0; fi

# uv can hard-link installed packages to its cache. Replace only the local file.
staged="$(mktemp "${target}.XXXXXX")"
trap 'rm -f "$staged"' EXIT
patch -sf -F 0 -r /dev/null -o "$staged" "$target" "$patch_file"
chmod 644 "$staged"
mv -f "$staged" "$target"
