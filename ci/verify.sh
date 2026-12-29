#!/usr/bin/env bash
# Every check of the web app. The workflows of both repositories run it.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
npm run lint
npm run format:check
npm run api:types
git diff --exit-code src/app/core/api/schema.d.ts || {
  echo "The API types are older than openapi.yaml: run npm run api:types and commit the result." >&2
  exit 1
}
npm test -- --watch=false
npm run build
npm audit --omit=dev
