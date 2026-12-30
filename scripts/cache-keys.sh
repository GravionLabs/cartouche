#!/usr/bin/env bash
# The versions of what the gate downloads, as the lines "<name>=<versions>" the workflow CI makes its cache keys of:
# the browsers of the browser tests belong to the version of Playwright in the lockfile, so their value is that version
# and their names, as a cache is never written again under the same key; and the tests of the extension
# run in the pinned VS Code, in the oldest one the extension names and in VS Code for the Web of the pinned version,
# which the value names as "web". Fails when one cannot be read, so that no cache
# is kept under a key without a version. Takes the root of the repository, or of a copy of the three files it reads.
set -euo pipefail
cd "${1:-"$(dirname "$0")/.."}"

# Each value is one version, or several joined by "-".
versions() {
  local found
  found=$(sed -nE "$1" "$2" | sort -u | paste -sd- -)
  if ! [[ "$found" =~ ^[0-9][0-9A-Za-z.+-]*$ ]]; then
    echo "error: no version of $3 in $2" >&2
    return 1
  fi
  printf '%s' "$found"
}

playwright=$(versions "s/^  playwright-core@([^:(']+):.*/\1/p" pnpm-lock.yaml Playwright)
pinned=$(versions "s/^const VSCODE_VERSION = '([^']+)';.*/\1/p" apps/vscode/test/vscode.ts 'the pinned VS Code')
oldest=$(versions 's/^ *"vscode": *"\^([0-9][^"]*)".*/\1/p' apps/vscode/package.json 'the oldest VS Code')
# The browsers that scripts/verify.sh installs.
browsers=chromium-firefox-webkit
printf 'playwright=%s_%s\nvscode=%s_%s_web\n' "$playwright" "$browsers" "$pinned" "$oldest"
