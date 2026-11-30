#!/usr/bin/env bash
set -euo pipefail
if ! "$(dirname "${BASH_SOURCE[0]}")/setup.sh"; then
  echo "!!! environment preparation is incomplete; resolve the error and rerun setup.sh before starting services" >&2
fi
echo "==> workspace may be opened"
