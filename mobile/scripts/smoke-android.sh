#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export LOCALFLOW_USER_DATA
LOCALFLOW_USER_DATA=$(mktemp -d)
cleanup() {
  if [[ -n "${host:-}" ]]; then kill "$host" || true; wait "$host" || true; fi
  rm -rf "$LOCALFLOW_USER_DATA"
}
trap cleanup EXIT
screen() {
  for attempt in {1..20}; do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null || continue
    adb exec-out cat /sdcard/ui.xml > "$LOCALFLOW_USER_DATA/ui"
    if grep -q "$1" "$LOCALFLOW_USER_DATA/ui"; then
      adb exec-out screencap -p > "dist/$2.png"
      return
    fi
    sleep 1
  done
  adb exec-out screencap -p > dist/failed.png
  adb logcat -d -s AndroidRuntime:E ReactNativeJS:E | grep -v 'localflow://' || true
  echo "Did not find $1" >&2
  exit 1
}
adb install dist/*-Android-development.apk
adb shell am start -W -n app.localflow.mobile/.MainActivity
screen 'Start without a computer' welcome
node tests/simulator-host.mjs "$LOCALFLOW_USER_DATA/code" &
host=$!
for attempt in {1..30}; do
  [[ -s "$LOCALFLOW_USER_DATA/code" ]] && break
  sleep 1
done
adb shell am start -W -a android.intent.action.VIEW -d "$(cat "$LOCALFLOW_USER_DATA/code")" app.localflow.mobile >/dev/null
# Android offers the optional floating microphone after pairing.
screen 'Talk in every app\|Field notes' connected
if grep -q 'Talk in every app' "$LOCALFLOW_USER_DATA/ui"; then adb shell input keyevent BACK; fi
screen 'Field notes' notes
# What the user would see as a technical error is one, even if the page behind it is there.
sleep 5
if adb logcat -d | grep -A25 'LocalFlowSystem: \|Phone search was not updated' | grep -v 'localflow://'; then
  echo 'The phone search was not updated.' >&2
  exit 1
fi
