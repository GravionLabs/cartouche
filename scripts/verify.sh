#!/usr/bin/env bash
# The gate: what CI runs in the job `ci`, and what runs before a commit. A new package or app takes part by having the
# scripts `typecheck`, `build` and `test`; nothing here or in the workflow changes for it.
set -euo pipefail
cd "$(dirname "$0")/.."

# Also says how long each step took, and lists them at the end.
source scripts/step-times.sh
tmp=
passed=
finish() {
  status=$?
  report_step_times || true
  if [ -n "$tmp" ]; then
    left=$(ls -A "$tmp")
    if [ -n "$left" ]; then
      printf '\nerror: the tests left this in their temp directory:\n%s\n' "$left" >&2
      passed=
    fi
    rm -rf "$tmp"
  fi
  # An interrupted gate can end here with the status of the last command that finished.
  if [ -z "$passed" ] && [ "$status" -eq 0 ]; then status=1; fi
  if [ "$status" -eq 0 ]; then printf '\nverify: all checks passed\n'; fi
  exit "$status"
}
trap finish EXIT

step "install"
pnpm install --frozen-lockfile
step "format"
pnpm run format:check
step "scripts of the gate"
scripts/test-gate.sh
step "ADR numbers"
scripts/check-adr-numbers.sh
step "SVG files parse"
git ls-files -z '*.svg' | xargs -0 -n1 python3 -c 'import sys, xml.dom.minidom as m; m.parse(sys.argv[1])'
step "lint"
pnpm run lint
step "typecheck"
pnpm run typecheck
step "build"
pnpm run build
# A runner of CI has no browser of Playwright yet; a developer machine is told to install it.
if [ -n "${CI:-}" ]; then
  pnpm --filter @gravionlabs/cartouche-web exec playwright install --only-shell chromium
fi
# From here on the tests run, with a temp directory of their own that has to be empty afterwards, also when one of them
# fails. It is directly in /tmp, as the path of a Unix socket below it is limited to about 100 bytes.
# The caches of the code Playwright and Node compile are meant to stay, so they stay where they are without this.
export PWTEST_CACHE_DIR="${PWTEST_CACHE_DIR:-${TMPDIR:-/tmp}/playwright-transform-cache-$(id -u)}"
export NODE_COMPILE_CACHE="${NODE_COMPILE_CACHE:-${TMPDIR:-/tmp}/node-compile-cache}"
tmp=$(mktemp -d /tmp/cv.XXXXXX)
export TMPDIR="$tmp"
step "test"
pnpm run test
step "browser tests"
# Also the tests of the extension in a real VS Code: on Linux under xvfb-run, elsewhere skipped with a message.
pnpm -r --workspace-concurrency=1 --if-present run e2e
step "Rust of the desktop app"
# The crate for files has its own tests and needs no system libraries; of the app around it only the format is checked,
# as building it needs the web view of the system.
if command -v cargo >/dev/null; then
  cargo fmt --check --manifest-path apps/desktop/files/Cargo.toml
  cargo fmt --check --manifest-path apps/desktop/src-tauri/Cargo.toml
  cargo clippy --locked --all-targets --manifest-path apps/desktop/files/Cargo.toml -- -D warnings
  cargo test --locked --manifest-path apps/desktop/files/Cargo.toml
elif [ -n "${CI:-}" ]; then
  echo "error: Rust is not installed" >&2
  exit 1
else
  echo "skipped: Rust is not installed, so cargo fmt, clippy and test did not run"
fi
# Last: the benchmarks measure time, so everything that can fail for another reason has run before.
step "performance budgets"
pnpm run perf
passed=1
