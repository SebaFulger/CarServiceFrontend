#!/usr/bin/env bash
# Builds the web part of the phone apps for one environment and puts it into both projects (ADR 0015).
#
#   API_ORIGIN=https://app.example.ro FILES_ORIGIN=https://files.example.ro ci/build-app.sh
#
# Then ios/ is built by Xcode and android/ by Gradle. An app cannot be moved to another server later.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${API_ORIGIN:?The address of the server, without a path}"
: "${FILES_ORIGIN:?The address that stored files are read from}"
id_suffix="${APP_ID_SUFFIX:-}"
version="${APP_VERSION:-1.0.0}"

# These end up in a policy, a project file and a path, so nothing else may be in them.
for origin in "$API_ORIGIN" "$FILES_ORIGIN"; do
  [[ "$origin" =~ ^(https://[a-z0-9.-]+(:[0-9]+)?|http://localhost(:[0-9]+)?)$ ]] || {
    echo "Not an https address without a path: $origin" >&2
    exit 1
  }
done
[[ "$version" =~ ^[0-9]{1,3}\.[0-9]{1,2}\.[0-9]{1,2}$ ]] || {
  echo "The version needs three numbers: $version" >&2
  exit 1
}
[[ "$id_suffix" =~ ^(\.[a-z]+)?$ ]] || {
  echo "The suffix is a dot and small letters: $id_suffix" >&2
  exit 1
}

# As in nginx: a DSN is https://<key>@<host>/<project>, and the page may send reports to its host.
reports_origin=
if [[ "${SENTRY_DSN:-}" =~ ^(https://)[^@/]+@([^/]+)/ ]]; then
  reports_origin="${BASH_REMATCH[1]}${BASH_REMATCH[2]}"
fi

# Android needs the settings of the owner's Firebase project. Registering without them ends the whole app (ADR 0019).
push=ios
if [[ -f android/app/google-services.json ]]; then
  push="ios android"
fi

# Both stores only have the app for everybody. One with a suffix, such as that for staging, must not send anyone there.
app_store_id="${APP_STORE_ID:-}"
play_store_id=ro.carservice.app
if [[ -n "$id_suffix" ]]; then
  app_store_id=
  play_store_id=
fi

npx ng build --configuration production,app

www=dist/app/browser
sed -i.bak \
  -e "s|__API_ORIGIN__|$API_ORIGIN|g" \
  -e "s|__FILES_ORIGIN__|$FILES_ORIGIN|g" \
  -e "s|__SENTRY_ORIGIN__|$reports_origin|g" \
  -e "s|__SENTRY_DSN__|${SENTRY_DSN:-}|g" \
  -e "s|__SENTRY_ENVIRONMENT__|${SENTRY_ENVIRONMENT:-}|g" \
  -e "s|__APP_VERSION__|$version|g" \
  -e "s|__APP_STORE_ID__|$app_store_id|g" \
  -e "s|__PLAY_STORE_ID__|$play_store_id|g" \
  -e "s|__PUSH__|$push|g" \
  "$www/index.html"
rm "$www/index.html.bak"
if grep -n '__[A-Z_]*__' "$www/index.html"; then
  echo "The page has a name that nobody has filled in." >&2
  exit 1
fi
cp android/web-view-too-old.html "$www/"
# They are for error reports. In an app anybody could unpack them.
find dist/app -name '*.map' -delete

IFS=. read -r major minor patch <<<"$version"
host="${API_ORIGIN#*://}"
host="${host%%:*}"
cat >android/app.properties <<EOT
version=$version
idSuffix=$id_suffix
linkHost=$host
EOT
cat >ios/App/Built.xcconfig <<EOT
APP_VERSION = $version
APP_BUILD = $((10#$major * 10000 + 10#$minor * 100 + 10#$patch))
APP_ID_SUFFIX = $id_suffix
LINK_HOST = $host
EOT

# Otherwise the tool tells its makers about this project.
CAP_TELEMETRY_DISABLED=1 npx cap sync
