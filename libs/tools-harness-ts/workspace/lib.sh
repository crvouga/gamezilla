#!/usr/bin/env bash

WORKSPACE_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
export WORKSPACE_PATH

git_common_dir="$(git -C "$WORKSPACE_PATH" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
if [ "$(basename "$git_common_dir")" = '.git' ]; then
  WORKSPACE_ROOT_PATH="$(cd "$(dirname "$git_common_dir")" && pwd -P)"
else
  WORKSPACE_ROOT_PATH="$WORKSPACE_PATH"
fi
export WORKSPACE_ROOT_PATH
unset git_common_dir

cd "$WORKSPACE_PATH" || exit 1

if [ ! -f mise.lock ]; then
  export MISE_LOCKFILE=false MISE_LOCKED=false
fi

workspace_quiet() {
  local label="$1" log status=0
  shift
  log="$(mktemp "${TMPDIR:-/tmp}/workspace-step.XXXXXX")"
  echo "==> $label"
  "$@" >"$log" 2>&1 || status=$?
  if [ "$status" -ne 0 ]; then
    cat "$log"
    echo "!!! $label failed (exit $status)" >&2
  fi
  rm -f "$log"
  return "$status"
}

workspace_activate_tools() {
  if [ -x "$HOME/.local/bin/mise" ]; then
    export PATH="$HOME/.local/bin:$PATH"
  fi
  if command -v mise >/dev/null 2>&1; then
    local workspace_mise_env
    echo "==> activating installed workspace tools" >&2
    if [ "${1:-}" = quiet ]; then
      workspace_mise_env="$(MISE_OFFLINE=1 MISE_AUTO_INSTALL=0 mise env --shell bash </dev/null 2>>"${WORKSPACE_LAUNCH_LOG:-/dev/null}")" || return 1
    else
      workspace_mise_env="$(MISE_OFFLINE=1 MISE_AUTO_INSTALL=0 mise env --shell bash </dev/null)" || return 1
    fi
    eval "$workspace_mise_env"
  fi
}
