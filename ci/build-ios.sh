#!/usr/bin/env bash
# Builds the iPhone app as an archive without a signature of Apple. It needs macOS with Xcode 27. The archive is in dist/ios
# afterwards. The settings are those of build-app.sh:
#   API_ORIGIN=https://carservice.example FILES_ORIGIN=https://files.example APP_VERSION=1.4.0 ci/build-ios.sh
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
ci/build-app.sh

archive=dist/ios/CarService.xcarchive
rm -rf dist/ios
# Package.resolved holds the versions of the Swift packages, as package-lock.json does for npm.
xcodebuild archive -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination generic/platform=iOS -archivePath "$archive" -onlyUsePackageVersionsFromResolvedFile \
  CODE_SIGNING_ALLOWED=NO

# Without a profile of Apple, Xcode leaves out what the app may do, such as opening links. Signing for the store takes it
# from the signature that is there, so the archive gets one that names nobody.
app=$archive/Products/Applications/App.app
host=$(sed -n 's/^LINK_HOST = //p' ios/App/Built.xcconfig)
entitlements=dist/ios/App.entitlements
sed "s|\$(LINK_HOST)|$host|g" ios/App/App/App.entitlements >"$entitlements"
if [[ -z $host ]] || grep -F "\$(" "$entitlements" >&2; then
  echo "App.entitlements has a name that nobody has filled in." >&2
  exit 1
fi
codesign --force --sign - --entitlements "$entitlements" "$app"
rm "$entitlements"

info() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
built="$(info CFBundleIdentifier) $(info CFBundleShortVersionString)"
if [[ $built != "ro.carservice.app${APP_ID_SUFFIX:-} ${APP_VERSION:-1.0.0}" ]]; then
  echo "The archive is $built, which nobody asked for." >&2
  exit 1
fi
du -sh "$archive"
