#!/usr/bin/env bash
# Builds the Android app without a signature: an APK to try on a phone or an emulator, and the bundle for Google Play.
# Both are in dist/android afterwards. The settings are those of build-app.sh:
#   API_ORIGIN=https://carservice.example FILES_ORIGIN=https://files.example APP_VERSION=1.4.0 ci/build-android.sh
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
ci/build-app.sh
(cd android && ./gradlew --no-daemon --console=plain assembleDebug bundleRelease)

out=dist/android
rm -rf "$out"
mkdir -p "$out"
cp android/app/build/outputs/apk/debug/app-debug.apk "$out/CarService-debug.apk"
cp android/app/build/outputs/bundle/release/app-release.aab "$out/CarService.aab"
unzip -p "$out/CarService.aab" base/manifest/AndroidManifest.xml >"$out/manifest"
for value in "ro.carservice.app${APP_ID_SUFFIX:-}" "${APP_VERSION:-1.0.0}"; do
  grep -aqF -- "$value" "$out/manifest" || { echo "The bundle does not say that it is $value." >&2; exit 1; }
done
rm "$out/manifest"
ls -lh "$out"
