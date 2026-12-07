#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

target="${1:-dmg}"
if [[ "$(uname -s)" != Darwin || ( "$target" != dir && "$target" != dmg && "$target" != release ) ]]; then
  echo "Run on macOS with the target dir, dmg or release." >&2
  exit 1
fi
case "$(uname -m):$(node -p 'process.arch')" in
  arm64:arm64|x86_64:x64) ;;
  *) echo "Use Node.js for the same architecture as the build shell." >&2; exit 1 ;;
esac
uv_bin="$(command -v uv || true)"
if [[ -z "$uv_bin" && -x runtime/tools/uv ]]; then uv_bin="$PWD/runtime/tools/uv"; fi
if [[ -z "$uv_bin" ]]; then echo "Install uv on the build machine." >&2; exit 1; fi
npm ci
mkdir -p runtime/tools runtime/macos-stage
if [[ ! "$uv_bin" -ef runtime/tools/uv ]]; then cp "$uv_bin" runtime/tools/uv; fi
swiftc -O scripts/macos-input.swift -o runtime/tools/localflow-input
node scripts/stage-cloudflared.cjs
PLAYWRIGHT_BROWSERS_PATH="$PWD/runtime/browsers" node node_modules/playwright/cli.js install chromium

# Stage a relocatable interpreter and only release dependencies, separate from the
# developer's virtual environment. Keep the clean managed interpreter as a build cache.
export UV_PYTHON_INSTALL_DIR="$PWD/runtime/macos-stage/interpreters"
"$uv_bin" python install 3.11 --no-bin
interpreter="$("$uv_bin" python find --managed-python --system 3.11)"
prefix="$("$interpreter" -I -c 'import sys; print(sys.base_prefix)')"
stage="$(mktemp -d "$PWD/runtime/macos-stage/package.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
export LOCALFLOW_BUILD_PYTHON="$stage/python"
ditto "$prefix" "$LOCALFLOW_BUILD_PYTHON"
python_bin="$LOCALFLOW_BUILD_PYTHON/bin/python3.11"
packages="$("$python_bin" -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')"
[[ "$packages" == "$LOCALFLOW_BUILD_PYTHON/"* ]]
"$uv_bin" pip install --python "$python_bin" --target "$packages" --link-mode copy -r backend/requirements.txt
PYTHONNOUSERSITE=1 bash scripts/enable-whisper-single-pass-macos.sh "$python_bin"
"$python_bin" -I -B -c 'import av, ctranslate2, faster_whisper, onnx_asr, onnxruntime'

# Ship Whisper large-v3 like the Windows installer. Reuse a copy that an installed LocalFlow
# already downloaded, then let Hugging Face verify every file against the published snapshot.
model_dir=models/whisper/large-v3
model_files=(config.json model.bin preprocessor_config.json tokenizer.json vocabulary.json)
model_complete() { local file; for file in "${model_files[@]}"; do [[ -s "$1/$file" ]] || return 1; done; }
if [[ "${LOCALFLOW_MAC_BUNDLE_MODEL:-1}" != 0 || "$target" == release ]] && ! model_complete "$model_dir"; then
  partial="$model_dir.partial"
  installed="$HOME/Library/Application Support/LocalFlow/runtime/models/whisper/large-v3"
  mkdir -p "$partial"
  if model_complete "$installed"; then
    for file in "${model_files[@]}"; do cp -c "$installed/$file" "$partial/$file"; done
  fi
  "$python_bin" -I -B -c 'import sys; from faster_whisper.utils import download_model; download_model("large-v3", output_dir=sys.argv[1])' "$partial"
  model_complete "$partial"
  rm -rf "$partial/.cache" "$model_dir"
  mv "$partial" "$model_dir"
fi

npm run build:release
build_app() { node node_modules/electron-builder/cli.js --config build/macos-release.cjs --mac "$1" --publish never; }
if [[ "$target" != release ]]; then
  build_app "$target"
  exit 0
fi

notarize() {
  if [[ -z "${LOCALFLOW_NOTARY_PROFILE:-}" ]]; then
    echo "LOCALFLOW_NOTARY_PROFILE is not set, so $1 is not notarized." >&2
    return
  fi
  xcrun notarytool submit "$1" --keychain-profile "$LOCALFLOW_NOTARY_PROFILE" --wait
  xcrun stapler staple "$1"
  xcrun stapler validate "$1"
}
version="$(node -p 'require("./package.json").version')"
name="LocalFlow-$version-macOS-$(node -p 'process.arch')"
publish=release/macos-publish
rm -rf release/macos-update "$publish"
mkdir -p "$publish"

# The update image leaves the model out; installed copies keep it in the user's model folder.
LOCALFLOW_MAC_BUNDLE_MODEL=0 build_app dmg
notarize "release/macos-update/$name-update.dmg"
LOCALFLOW_MAC_BUNDLE_MODEL=1 build_app dmg
notarize "release/macos/$name.dmg"

# GitHub release files must be smaller than 2 GiB, so split the full image like the Windows package.
seven_zip="$(node -e 'require("app-builder-lib/out/toolsets/7zip").getPath7za().then(console.log)' | tail -n 1)"
(cd release/macos && "$seven_zip" a -t7z -mx0 -v1900m -bsp0 "../../$publish/$name.7z" "$name.dmg")
"$seven_zip" t "$publish/$name.7z.001" -bsp0
cp -c "release/macos-update/$name-update.dmg" "$publish/"
(cd "$publish" && shasum -a 256 "$name"* > "SHA256SUMS-${name#LocalFlow-}.txt")
echo "Upload every file in $publish to the GitHub release."
