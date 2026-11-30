#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=libs/tools-harness-ts/workspace/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
# shellcheck source=libs/tools-harness-ts/workspace/install.sh
. "$(dirname "${BASH_SOURCE[0]}")/install.sh"

step_install() {
  if workspace_install_is_current; then
    return 0
  fi
  echo "==> package manifests changed since the last install"
  workspace_install
}

step_merge() {
  workspace_warn_unmerged
}

case "${1:-}" in
  install) step_install ;;
  merge) step_merge ;;
  *)
    echo "usage: step.sh install|merge" >&2
    exit 2
    ;;
esac
