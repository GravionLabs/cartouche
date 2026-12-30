#!/usr/bin/env bash
# The tests of what the gate and its workflow are made of: scripts/step-times.sh and scripts/cache-keys.sh.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

fail() {
  printf 'error: %s\n' "$1" >&2
  exit 1
}
contains() { [[ "$1" == *"$2"* ]] || fail "expected \"$2\" in:"$'\n'"$1"; }

# A step that fails is listed with its time, on the output and in the summary of the run; so are those before it.
cat >"$work/gate.sh" <<'GATE'
set -euo pipefail
source "$1/step-times.sh"
trap report_step_times EXIT
step "one"
SECONDS=$((SECONDS + 5))
step "two words"
SECONDS=$((SECONDS + 125))
false
step "never"
GATE
status=0
out=$(GITHUB_STEP_SUMMARY="$work/summary.md" bash "$work/gate.sh" "$scripts") || status=$?
[ "$status" -eq 1 ] || fail "the gate of the test ended with $status, not 1"
contains "$out" "-- one took 5s"
contains "$out" "-- two words took 2m 05s"
contains "$out" "  2m 10s  total"
[[ "$out" != *never* ]] || fail "a step that did not start is listed"
summary=$(cat "$work/summary.md")
contains "$summary" "| one | 5s |"
contains "$summary" "| two words | 2m 05s |"
contains "$summary" "| total | 2m 10s |"

# Without a step there is nothing to list.
out=$(bash -c 'set -euo pipefail; source "$1/step-times.sh"; report_step_times' _ "$scripts")
[ -z "$out" ] || fail "a list without a step: $out"

# The keys come from the three files, and a file without its version fails.
mkdir -p "$work/repo/apps/vscode/test"
printf "packages:\n\n  playwright-core@1.2.3:\n    resolution: {}\n\nsnapshots:\n\n  playwright-core@1.2.3: {}\n" \
  >"$work/repo/pnpm-lock.yaml"
printf "const VSCODE_VERSION = '1.150.0';\n" >"$work/repo/apps/vscode/test/vscode.ts"
printf '{\n  "engines": {\n    "vscode": "^1.100.0"\n  }\n}\n' >"$work/repo/apps/vscode/package.json"
out=$("$scripts/cache-keys.sh" "$work/repo")
[ "$out" = $'playwright=1.2.3_chromium-firefox-webkit\nvscode=1.150.0_1.100.0_web' ] || fail "keys: $out"
for file in pnpm-lock.yaml apps/vscode/test/vscode.ts apps/vscode/package.json; do
  cp "$work/repo/$file" "$work/kept"
  : >"$work/repo/$file"
  if out=$("$scripts/cache-keys.sh" "$work/repo" 2>&1); then fail "keys without the version of $file: $out"; fi
  contains "$out" "error: no version of"
  cp "$work/kept" "$work/repo/$file"
done
# And those of this repository can be read.
"$scripts/cache-keys.sh" >/dev/null
