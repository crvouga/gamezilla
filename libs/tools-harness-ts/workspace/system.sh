#!/usr/bin/env bash

workspace_bootstrap_mise() {
  if command -v mise >/dev/null 2>&1; then
    return 0
  fi
  local mise_bin="$HOME/.local/bin" installer status=0
  if [ ! -x "$mise_bin/mise" ]; then
    echo "==> installing mise"
    installer="$(mktemp "${TMPDIR:-/tmp}/workspace-mise.XXXXXX")" || return 1
    if curl --fail --silent --show-error --location https://mise.run --output "$installer"; then
      MISE_INSTALL_PATH="$mise_bin/mise" sh "$installer" || status=$?
    else
      status=$?
    fi
    rm -f "$installer"
    [ "$status" -eq 0 ] || return "$status"
  fi
  export PATH="$mise_bin:$PATH"
  command -v mise >/dev/null 2>&1
}

workspace_mise_required_version() {
  MISE_OFFLINE=1 MISE_AUTO_INSTALL=0 mise env --shell bash </dev/null 2>&1 >/dev/null |
    sed -n 's/.*mise version \([0-9][0-9.]*\) is required, but you are using.*/\1/p' |
    head -n 1
}

workspace_update_mise() {
  local required target installer status=0
  required="$(workspace_mise_required_version || true)"
  [ -n "$required" ] || return 1
  target="$(command -v mise)" || return 1
  echo "==> updating mise to $required, which a mise config requires"
  installer="$(mktemp "${TMPDIR:-/tmp}/workspace-mise.XXXXXX")" || return 1
  if curl --fail --silent --show-error --location https://mise.run --output "$installer"; then
    MISE_VERSION="v$required" MISE_INSTALL_PATH="$target" sh "$installer" || status=$?
  else
    status=$?
  fi
  rm -f "$installer"
  if [ "$status" -ne 0 ]; then
    echo "!!! mise $required is required and could not be installed over $target" >&2
    return "$status"
  fi
  required="$(workspace_mise_required_version || true)"
  if [ -n "$required" ]; then
    echo "!!! mise is still older than the required $required after updating $target" >&2
    return 1
  fi
}

workspace_missing_tools() {
  MISE_OFFLINE=1 MISE_AUTO_INSTALL=0 mise ls --current --missing --local </dev/null 2>>"${WORKSPACE_LAUNCH_LOG:-/dev/null}" |
    awk -v scope="${1:-all}" '
      $3 != "(lazy)" && (scope != "runtime" || $1 == "bun" || $1 == "node") { print $1 }
    '
}

workspace_system() {
  local status=0 mise_env missing tool
  local -a missing_tools=()
  workspace_bootstrap_mise || return 1
  if ! mise trust --quiet mise.toml </dev/null 2>>"${WORKSPACE_LAUNCH_LOG:-/dev/null}"; then
    workspace_update_mise || true
    mise trust --quiet mise.toml </dev/null || return 1
  fi
  missing="$(workspace_missing_tools "${1:-all}")" || return 1
  if [ -n "$missing" ]; then
    while IFS= read -r tool; do missing_tools+=("$tool"); done <<< "$missing"
    echo "==> installing pinned tools: ${missing_tools[*]}"
    mise install --yes "${missing_tools[@]}" </dev/null >&2 || status=$?
  fi
  mise_env="$(MISE_OFFLINE=1 MISE_AUTO_INSTALL=0 mise env --shell bash </dev/null)" || return 1
  eval "$mise_env"
  return "$status"
}
