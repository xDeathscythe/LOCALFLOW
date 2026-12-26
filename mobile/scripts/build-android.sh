#!/usr/bin/env bash
# Same APK and architecture list as build-android.ps1.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_ENV=production CI=1
[[ -d android ]] || npx expo prebuild --platform android --no-install
(cd android && ./gradlew :app:assembleRelease --no-daemon --max-workers=4 \
  "-PreactNativeArchitectures=${1:-arm64-v8a,x86_64}" \
  "-Dorg.gradle.jvmargs=-Xmx${GRADLE_MEMORY:-4096m} -XX:MaxMetaspaceSize=1024m" \
  -Pkotlin.compiler.execution.strategy=in-process)
version=$(node -p "require('./app.json').expo.version")
apk="dist/LocalFlow-$version.apk"
mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk "$apk"
if [[ -n "${LOCALFLOW_KEYSTORE:-}" ]]; then
  signer=$(node -e 'const fs = require("node:fs"), dir = process.env.ANDROID_HOME + "/build-tools";
    console.log(dir + "/" + fs.readdirSync(dir).filter(v => fs.existsSync(dir + "/" + v + "/apksigner"))
      .sort((a,b) => a.localeCompare(b, "en", { numeric: true })).pop() + "/apksigner")')
  "$signer" sign --v4-signing-enabled false --ks "$LOCALFLOW_KEYSTORE" --ks-pass "file:$LOCALFLOW_KEYSTORE.pass" "$apk"
fi
echo "Built $PWD/$apk"
