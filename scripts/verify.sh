#!/usr/bin/env bash
# The gate: what CI runs in the job `ci`, and what runs before a commit. A new package or app takes part by having the
# scripts `typecheck`, `build` and `test`; nothing here or in the workflow changes for it.
# Usage: verify.sh                      everything
#        verify.sh --changed [<base>]   what the difference to <base> reaches, uncommitted files included: the changed
#                                       packages and those that depend on them; <base> is by default origin/release/next
#        verify.sh --changed --local [<base>]
#                                       the narrower selection of a session: tests and budgets of the changed packages
#                                       only, browser tests only when they changed; the rest is left to CI
# Format, lint, ADR numbers and the SVG check always run for the whole repository. The selection is scripts/select with
# the rules of scripts/changed-paths.json. CARTOUCHE_GATE_SELECTOR is a folder that holds other ones in place of
# scripts/: CI passes those of the base commit.
set -euo pipefail

usage() {
  echo "usage: verify.sh [--changed [--local] [<base>]]" >&2
  exit 2
}
changed= base=origin/release/next local_only=
if [ $# -gt 0 ]; then
  [ "$1" = --changed ] || usage
  shift
  changed=1
  if [ "${1:-}" = --local ]; then
    local_only=--local
    shift
  fi
  [ $# -le 1 ] || usage
  if [ $# -eq 1 ]; then
    case $1 in --*) usage ;; esac
    base=$1
  fi
fi
cd "$(dirname "$0")/.."

# Also says how long each step took, and lists them at the end.
source scripts/step-times.sh
tmp=
passed=
all=1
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
  if [ "$status" -eq 0 ]; then
    if [ -n "$all" ]; then printf '\nverify: all checks passed\n'; else printf '\nverify: the selected checks passed\n'; fi
  fi
  exit "$status"
}
trap finish EXIT

rust=1
typechecks=() builds=() tests=() perfs=() e2es=()
if [ -n "$changed" ]; then
  step "selection"
  selector=${CARTOUCHE_GATE_SELECTOR:-scripts}
  # Anything but a complete plan with "all=0" means everything.
  if plan=$(node "$selector/select/main.mjs" --rules "$selector/changed-paths.json" --base "$base" ${local_only:+"$local_only"}) &&
    [[ $'\n'"$plan"$'\n' == *$'\nall=0\n'*$'\nend\n'* ]]; then
    all= rust=
    while IFS='=' read -r key value; do
      case $key in
      typecheck) typechecks+=(--filter "$value") ;;
      # The three dots add what the package depends on, which has to be built before it.
      build) builds+=(--filter "$value...") ;;
      test) tests+=(--filter "$value") ;;
      perf) perfs+=(--filter "$value") ;;
      e2e) e2es+=(--filter "$value") ;;
      rust) [ "$value" != 1 ] || rust=1 ;;
      esac
    done <<<"$plan"
  else
    echo "verify: everything runs"
  fi
fi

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
step "tests of the selection"
node --test scripts/select/select.test.mjs
step "typecheck"
# `pnpm -r` without a filter would run all packages, so a step with an empty selection is left out here.
if [ -n "$all" ]; then
  pnpm run typecheck
elif [ ${#typechecks[@]} -gt 0 ]; then
  pnpm -r "${typechecks[@]}" --if-present run typecheck
else
  echo "left out: no package of the selection"
fi
step "build"
if [ -n "$all" ]; then
  pnpm run build
elif [ ${#builds[@]} -gt 0 ]; then
  pnpm -r "${builds[@]}" --filter '!@gravionlabs/cartouche-desktop' --if-present run build
else
  echo "left out: no package of the selection"
fi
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
if [ -n "$all" ]; then
  pnpm run test
elif [ ${#tests[@]} -gt 0 ]; then
  pnpm -r "${tests[@]}" --if-present run test
else
  echo "left out: no package of the selection"
fi
step "browser tests"
# Also the tests of the extension in a real VS Code: on Linux under xvfb-run, elsewhere skipped with a message.
if [ -n "$all" ]; then
  pnpm -r --workspace-concurrency=1 --if-present run e2e
elif [ ${#e2es[@]} -gt 0 ]; then
  pnpm -r "${e2es[@]}" --workspace-concurrency=1 --if-present run e2e
else
  echo "left out: none in the selection"
fi
step "Rust of the desktop app"
# The crate for files has its own tests and needs no system libraries; of the app around it only the format is checked,
# as building it needs the web view of the system.
if command -v cargo >/dev/null; then
  cargo fmt --check --manifest-path apps/desktop/files/Cargo.toml
  cargo fmt --check --manifest-path apps/desktop/src-tauri/Cargo.toml
  if [ -n "$rust" ]; then
    cargo clippy --locked --all-targets --manifest-path apps/desktop/files/Cargo.toml -- -D warnings
    cargo test --locked --manifest-path apps/desktop/files/Cargo.toml
  else
    echo "left out: clippy and test, apps/desktop has nothing to test here"
  fi
elif [ -n "${CI:-}" ]; then
  echo "error: Rust is not installed" >&2
  exit 1
else
  echo "skipped: Rust is not installed, so cargo fmt, clippy and test did not run"
fi
# Last: the benchmarks measure time, so everything that can fail for another reason has run before.
step "performance budgets"
if [ -n "$all" ]; then
  pnpm run perf
elif [ ${#perfs[@]} -gt 0 ]; then
  pnpm -r "${perfs[@]}" --workspace-concurrency=1 --if-present run perf
else
  echo "left out: no package of the selection"
fi
passed=1
