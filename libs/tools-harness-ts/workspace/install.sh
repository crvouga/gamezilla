#!/usr/bin/env bash
WORKSPACE_INSTALL_STAMP="node_modules/.workspace-install-fingerprint"

workspace_install_fingerprint() {
  local manifests
  manifests="$(find . \( -name node_modules -o -name '.?*' \) -prune -o -name package.json -print 2>/dev/null |
    LC_ALL=C sort || true)"
  {
    printf '%s\n' "$manifests"
    cat bun.lock mise.toml bunfig.toml 2>/dev/null || true
    printf '%s\n' "$manifests" | tr '\n' '\0' | xargs -0 cat 2>/dev/null || true
  } | cksum
}

workspace_install_is_current() {
  [ -x node_modules/.bin/turbo ] &&
    [ -f "$WORKSPACE_INSTALL_STAMP" ] &&
    [ "$(cat "$WORKSPACE_INSTALL_STAMP")" = "$(workspace_install_fingerprint)" ]
}

workspace_install_locked() {
  workspace_install_is_current && return 0
  local log backup dir
  rm -f "$WORKSPACE_INSTALL_STAMP"
  log="$(mktemp .cache/workspace-install.XXXXXX)" || return 1
  echo "==> bun install --frozen-lockfile"
  if ! TURBO_UI=false bun install --frozen-lockfile 2>&1 | tee "$log" >>"${WORKSPACE_LAUNCH_LOG:-/dev/null}"; then
    if ! grep -Eq '^EEXIST: (File exists: failed to (symlink dependencies|link package)|failed to link binaries)' "$log"; then
      if [ -z "${WORKSPACE_LAUNCH_LOG:-}" ]; then cat "$log" >&2; fi
      rm -f "$log"
      return 1
    fi
    echo "==> rebuilding conflicting Bun dependency links"
    local links=()
    for dir in node_modules/.bun node_modules/.bin {apps,libs,pkgs}/*/node_modules/.bin; do
      [ -e "$dir" ] || [ -L "$dir" ] || continue
      if [ -L "$(dirname "$dir")" ]; then
        echo "!!! cannot repair linked dependency directory $(dirname "$dir")" >&2
        return 1
      fi
      links+=("$dir")
    done
    backup="$(mktemp -d .cache/workspace-links.XXXXXX)" || return 1
    for dir in "${links[@]}"; do
      mkdir -p "$backup/$(dirname "$dir")" || return 1
      mv "$dir" "$backup/$dir" || return 1
    done
    if ! TURBO_UI=false bun install --frozen-lockfile 2>&1 | tee "$log" >>"${WORKSPACE_LAUNCH_LOG:-/dev/null}"; then
      if [ -z "${WORKSPACE_LAUNCH_LOG:-}" ]; then cat "$log" >&2; fi
      echo "!!! previous dependency links saved in $backup" >&2
      return 1
    fi
    rm -rf "$backup"
  fi
  rm -f "$log"
  mkdir -p "$(dirname "$WORKSPACE_INSTALL_STAMP")"
  workspace_install_fingerprint >"$WORKSPACE_INSTALL_STAMP"
}

workspace_install() {
  mkdir -p .cache
  if command -v flock >/dev/null 2>&1; then
    flock .cache/workspace-install.lock bash "${BASH_SOURCE[0]}"
  elif command -v lockf >/dev/null 2>&1; then
    lockf -k .cache/workspace-install.lock bash "${BASH_SOURCE[0]}"
  else
    workspace_install_locked
  fi
}

workspace_prepare_launch() {
  if ! workspace_install_is_current || ! workspace_activate_tools quiet; then
    echo "==> preparing missing or changed workspace dependencies"
    "$WORKSPACE_PATH/libs/tools-harness-ts/workspace/setup.sh" runtime || return 1
    workspace_activate_tools
  fi
}

workspace_warn_unmerged() {
  local count marked
  count="$(git diff --name-only --diff-filter=U -z 2>/dev/null | tr -cd '\0' | wc -c | tr -d ' ' || true)"
  if [ "${count:-0}" -eq 0 ]; then
    return 0
  fi
  echo "!!! merge in progress: $count unmerged path(s); dev may fail until the merge is concluded" >&2
  marked="$(git diff --name-only --diff-filter=U -z 2>/dev/null |
    xargs -0 grep -lE '^(<<<<<<<|>>>>>>>)( |$)' 2>/dev/null || true)"
  if [ -n "$marked" ]; then
    echo "!!! conflict markers remain in:" >&2
    printf '%s\n' "$marked" | sed 's/^/      /' >&2
  fi
  return 1
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -euo pipefail
  workspace_install_locked
fi
