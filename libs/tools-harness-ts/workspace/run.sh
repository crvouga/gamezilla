#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
. "$(dirname "${BASH_SOURCE[0]}")/install.sh"
WORKSPACE_LAUNCH_START_MS="$(workspace_now_ms)"
export WORKSPACE_LAUNCH_START_MS
export WORKSPACE_LAUNCH_LOG="$WORKSPACE_PATH/.cache/localhost-stack/dev.log"
mkdir -p "$(dirname "$WORKSPACE_LAUNCH_LOG")"
: > "$WORKSPACE_LAUNCH_LOG"
exec 3>&1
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
  prep_start_ms="$(workspace_now_ms)"
  workspace_prepare_launch
  prep_end_ms="$(workspace_now_ms)"
  export WORKSPACE_PREP_MS="$((prep_end_ms - prep_start_ms))"
  echo "==> stopping any stack this checkout already runs"
  stop_start_ms="$(workspace_now_ms)"
  bun libs/tools-harness-ts/scripts/kill-dev-stack.ts
  stop_end_ms="$(workspace_now_ms)"
  export WORKSPACE_STOP_MS="$((stop_end_ms - stop_start_ms))"
  . "$(dirname "${BASH_SOURCE[0]}")/port.sh"
} >>"$WORKSPACE_LAUNCH_LOG"
export TURBO_UI="${TURBO_UI:-stream}"
exec bun run --silent dev -- --web-port "$VITE_PORT" --keep-data "$@" 3>&-
