#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-current}"
EXTRA_ARGS=("${@:2}")

if [[ "$TARGET" == --* ]]; then
  node scripts/build-all.mjs "$@"
else
  node scripts/build-all.mjs "--target=${TARGET}" "${EXTRA_ARGS[@]}"
fi
