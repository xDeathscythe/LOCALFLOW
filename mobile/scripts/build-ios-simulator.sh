#!/usr/bin/env bash
# Release for the local simulator architecture. No distribution identity or device provisioning.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_ENV=production CI=1 COCOAPODS_DISABLE_STATS=true
derived=${1:-"$PWD/ios/build/DerivedData"}
[[ -d ios ]] || npx expo prebuild --platform ios --no-install
(cd ios && pod install)
xcodebuild -workspace ios/LocalFlow.xcworkspace -scheme LocalFlow -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$derived" \
  ARCHS="$(uname -m)" ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO build
echo "Built $derived/Build/Products/Release-iphonesimulator/LocalFlow.app"
