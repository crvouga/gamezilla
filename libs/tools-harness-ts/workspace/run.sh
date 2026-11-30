#!/usr/bin/env bash
# Start stack: repair checkout preparation when needed, replace any stack this
# checkout already runs (healthy, broken or orphaned), then start the owned
# local stack in the foreground. Rerunning always ends with one fresh stack.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
. "$(dirname "${BASH_SOURCE[0]}")/install.sh"
# Keep setup diagnostics in the linked log, including on a cold checkout.
export WORKSPACE_LAUNCH_LOG="$WORKSPACE_PATH/.cache/localhost-stack/dev.log"
mkdir -p "$(dirname "$WORKSPACE_LAUNCH_LOG")"
: > "$WORKSPACE_LAUNCH_LOG"
# Keep a terminal descriptor while setup owns stdout and stderr.
exec 3>&1
# Encode path bytes except URL-safe ASCII, preserving readable paths.
log_url="file://$(printf '%s' "$WORKSPACE_LAUNCH_LOG" | LC_ALL=C od -An -v -tu1 |
  awk '{
    for (i = 1; i <= NF; i++) {
      n = $i
      if ((n >= 48 && n <= 57) || (n >= 65 && n <= 90) || (n >= 97 && n <= 122) ||
          n == 45 || n == 46 || n == 47 || n == 95 || n == 126) printf "%c", n
      else printf "%%%02X", n
    }
  }')"
printf 'Logs: %s\n' "$log_url" >&3
launch_failed() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    printf 'Failed (%s). See Logs.\n' "$status" >&3
  fi
}
trap launch_failed EXIT
exec 2>>"$WORKSPACE_LAUNCH_LOG"
{
  workspace_prepare_launch
  # Stop by checkout ownership before selecting ports so they can be reused.
  echo "==> stopping any stack this checkout already runs"
  bun libs/tools-harness-ts/scripts/kill-dev-stack.ts
  . "$(dirname "${BASH_SOURCE[0]}")/port.sh"
} >>"$WORKSPACE_LAUNCH_LOG"
export TURBO_UI="${TURBO_UI:-stream}"
exec bun run --silent dev -- --web-port "$VITE_PORT" --keep-data "$@" 3>&-
