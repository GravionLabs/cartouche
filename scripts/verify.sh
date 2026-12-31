#!/usr/bin/env bash
# The gate: what CI runs, one job for each of its parts, and what runs before a commit. A new package or app takes part by having the
# scripts `typecheck`, `build` and `test`; nothing here or in the workflow changes for it.
# Usage: verify.sh                      everything
#        verify.sh --changed [<base>]   what the difference to <base> reaches, uncommitted files included: the changed
#                                       packages and those that depend on them; <base> is by default origin/release/next
#        verify.sh --changed --local [<base>]
#                                       the narrower selection of a session: tests and budgets of the changed packages
#                                       only, browser tests only when they changed; the rest is left to CI
#        verify.sh --whole [...]        the whole set, with any of these or --part before it: the flow in VS Code for
#                                       every kind of diagram and axe on every view in every theme. Without it they run
#                                       for one kind, and in one theme but for the views that differ by theme. CI runs
#                                       the whole set only before a release.
#        verify.sh --part <part> [...]  one part of any of these: static, unit, browser, vscode or budgets. CI runs each part in a
#                                       job of its own; without --part all run here, one after the other. Every check is
#                                       in exactly one part (scripts/select/parts.test.mjs); install and build are what a
#                                       part needs and run in several.
# Format, lint, ADR numbers, the size of AGENTS.md and the SVG check always run for the whole repository. The selection is scripts/select with
# the rules of scripts/changed-paths.json. CARTOUCHE_GATE_SELECTOR is a folder that holds other ones in place of
# scripts/: CI passes those of the base commit.
set -euo pipefail

# The jobs of .github/workflows/ci.yml name the same parts.
parts='static unit browser vscode budgets'
usage() {
  echo "usage: verify.sh [--whole] [--part ${parts// /|}] [--changed [--local] [<base>]]" >&2
  exit 2
}
part= changed= base=origin/release/next local_only=
# The tests read this. Only the switch sets it, not what the caller's environment happens to hold.
unset CARTOUCHE_WHOLE_SET
if [ "${1:-}" = --whole ]; then
  export CARTOUCHE_WHOLE_SET=1
  shift
fi
if [ "${1:-}" = --part ]; then
  part=${2:-}
  [[ -n "$part" && " $parts " == *" $part "* ]] || usage
  shift 2
fi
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
    local checks='all checks'
    [ -n "$all" ] || checks='the selected checks'
    printf '\nverify: %s%s passed\n' "$checks" "${part:+ of the part $part}"
  fi
  exit "$status"
}
trap finish EXIT

rust=1
typechecks=() builds=() tests=() perfs=() e2es=()
# The tests in VS Code are a part of their own; every other package with browser tests is in the part browser.
vscode_package=cartouche-vscode
vscode_tests=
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
      e2e)
        if [ "$value" = "$vscode_package" ]; then vscode_tests=1; else e2es+=(--filter "$value"); fi
        ;;
      rust) [ "$value" != 1 ] || rust=1 ;;
      esac
    done <<<"$plan"
  else
    echo "verify: everything runs"
  fi
fi

# Whether this run has the steps of the part $1.
in_part() { [ -z "$part" ] || [ "$part" = "$1" ]; }

step "install"
pnpm install --frozen-lockfile
if in_part static; then
  step "format"
  pnpm run format:check
  step "scripts of the gate"
  scripts/test-gate.sh
  step "ADR numbers"
  scripts/check-adr-numbers.sh
  step "size of AGENTS.md"
  node scripts/check-agents-md.mjs
  step "file size"
  node scripts/ratchets/file-size.mjs
  step "release folders"
  # A hint only: it names the releases whose folder of testdata/ is missing, and never fails the gate.
  node scripts/release-folders-hint.mjs
  step "SVG files parse"
  git ls-files -z '*.svg' | xargs -0 -n1 python3 -c 'import sys, xml.dom.minidom as m; m.parse(sys.argv[1])'
  step "lint"
  pnpm run lint
  step "tests of the selection"
  node --test scripts/select/select.test.mjs scripts/select/parts.test.mjs scripts/check-agents-md.test.mjs \
    scripts/release-parts.test.mjs scripts/update-files.test.mjs scripts/check-release.test.mjs scripts/release-testdata.test.mjs scripts/release-folders-hint.test.mjs scripts/ci-workflow.test.mjs scripts/publish-npm.test.mjs scripts/ratchets/file-size.test.mjs scripts/checks.test.mjs
  step "typecheck"
  # `pnpm -r` without a filter would run all packages, so a step with an empty selection is left out here.
  if [ -n "$all" ]; then
    pnpm run typecheck
  elif [ ${#typechecks[@]} -gt 0 ]; then
    pnpm -r "${typechecks[@]}" --if-present run typecheck
  else
    echo "left out: no package of the selection"
  fi
fi
[ -z "$all" ] || vscode_tests=1
# The part unit builds everything selected, so that is where a build that fails is found. browser, vscode and budgets need
# the build only when they have something to run.
browser= vscode= budgets=
if in_part browser && { [ -z "$part" ] || [ -n "$all" ] || [ ${#e2es[@]} -gt 0 ]; }; then browser=1; fi
if in_part vscode && { [ -z "$part" ] || [ -n "$vscode_tests" ]; }; then vscode=1; fi
if in_part budgets && { [ -z "$part" ] || [ -n "$all" ] || [ ${#perfs[@]} -gt 0 ]; }; then budgets=1; fi
if in_part unit || [ -n "$browser$vscode$budgets" ]; then
  step "build"
  if [ -n "$all" ]; then
    pnpm run build
  elif [ ${#builds[@]} -gt 0 ]; then
    pnpm -r "${builds[@]}" --filter '!@gravionlabs/cartouche-desktop' --if-present run build
  else
    echo "left out: no package of the selection"
  fi
fi
# A runner of CI has no browser of Playwright yet; a developer machine is told to install it. WebKit also needs libraries
# of the system that the runner lacks. scripts/cache-keys.sh names the browsers of the browser tests.
if [ -n "${CI:-}" ] && [ -n "$browser" ]; then
  pnpm --filter @gravionlabs/cartouche-web exec playwright install --only-shell chromium firefox
  pnpm --filter @gravionlabs/cartouche-web exec playwright install --with-deps webkit
fi
# The test of the extension in VS Code for the Web runs in Chromium.
if [ -n "${CI:-}" ] && [ -n "$vscode" ] && [ -n "$vscode_tests" ]; then
  pnpm --filter "$vscode_package" exec playwright install --only-shell chromium
fi
# From here on the tests run, with a temp directory of their own that has to be empty afterwards, also when one of them
# fails. It is directly in /tmp, as the path of a Unix socket below it is limited to about 100 bytes.
# The caches of the code Playwright and Node compile are meant to stay, so they stay where they are without this.
export PWTEST_CACHE_DIR="${PWTEST_CACHE_DIR:-${TMPDIR:-/tmp}/playwright-transform-cache-$(id -u)}"
export NODE_COMPILE_CACHE="${NODE_COMPILE_CACHE:-${TMPDIR:-/tmp}/node-compile-cache}"
tmp=$(mktemp -d /tmp/cv.XXXXXX)
export TMPDIR="$tmp"
if in_part unit; then
  step "test"
  if [ -n "$all" ]; then
    pnpm run test
  elif [ ${#tests[@]} -gt 0 ]; then
    pnpm -r "${tests[@]}" --if-present run test
  else
    echo "left out: no package of the selection"
  fi
fi
if in_part browser; then
  step "browser tests"
  if [ -n "$all" ]; then
    pnpm -r --filter "!$vscode_package" --workspace-concurrency=1 --if-present run e2e
  elif [ ${#e2es[@]} -gt 0 ]; then
    pnpm -r "${e2es[@]}" --workspace-concurrency=1 --if-present run e2e
  else
    echo "left out: none in the selection"
  fi
fi
if in_part vscode; then
  step "tests in VS Code"
  # The extension in a real VS Code and in VS Code for the Web: on Linux under xvfb-run, elsewhere skipped with a
  # message.
  if [ -n "$vscode_tests" ]; then
    pnpm --filter "$vscode_package" run e2e
  else
    echo "left out: none in the selection"
  fi
fi
if in_part static; then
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
fi
if in_part budgets; then
  # Last: the benchmarks measure time, so everything that can fail for another reason has run before.
  step "performance budgets"
  if [ -n "$all" ]; then
    pnpm run perf
  elif [ ${#perfs[@]} -gt 0 ]; then
    pnpm -r "${perfs[@]}" --workspace-concurrency=1 --if-present run perf
  else
    echo "left out: no package of the selection"
  fi
fi
passed=1
