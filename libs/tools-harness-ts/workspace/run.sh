#!/usr/bin/env bash
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
. "$(dirname "${BASH_SOURCE[0]}")/install.sh"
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
  workspace_prepare_launch
  echo "==> stopping any stack this checkout already runs"
  bun libs/tools-harness-ts/scripts/kill-dev-stack.ts
  . "$(dirname "${BASH_SOURCE[0]}")/port.sh"
} >>"$WORKSPACE_LAUNCH_LOG"
export TURBO_UI="${TURBO_UI:-stream}"
exec bun run --silent dev -- --web-port "$VITE_PORT" --keep-data "$@" 3>&-
