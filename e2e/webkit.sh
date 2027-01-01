#!/usr/bin/env bash
# Runs the browser tests in WebKit, which lives in a Linux container: webkit.sh [arguments of playwright test]
# Never start Playwright's WebKit on a Mac itself: after two minutes of it the kernel held 16 GB that did not come back, and
# the Mac had crashed three times before. The tests run here as always, and only the browser is in the container: it gets no
# files, and reaches the site through the tests, under the same address as every other browser.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
version=$(node --print 'require("@playwright/test/package.json").version')
image=carservice-webkit:$version
docker build --quiet --build-arg "PLAYWRIGHT=$version" --tag "$image" e2e/webkit >/dev/null

# Whoever reaches the port could use the browser, so it is open to this machine only, under a path that nobody knows.
path=/$(openssl rand -hex 16)
container=$(docker run --detach --rm --init --publish 127.0.0.1::3000 --cap-drop ALL \
  --security-opt no-new-privileges:true --shm-size 1g --memory 6g "$image" --path "$path")
trap 'docker rm --force "$container" >/dev/null' EXIT
for _ in $(seq 60); do
  if [[ $(docker logs "$container" 2>&1) == *'Listening on'* ]]; then break; fi
  sleep 0.5
done

port=$(docker port "$container" 3000 | head -n 1)
E2E_WEBKIT=ws://127.0.0.1:${port##*:}$path npx playwright test --config e2e "$@"
