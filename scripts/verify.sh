#!/usr/bin/env bash
# The gate: what CI runs in the job `ci`, and what runs before a commit. A new package or app takes part by having the
# scripts `typecheck`, `build` and `test`; nothing here or in the workflow changes for it.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$1"; }

step "install"
pnpm install --frozen-lockfile
step "format"
pnpm run format:check
step "SVG files parse"
git ls-files -z '*.svg' | xargs -0 -n1 python3 -c 'import sys, xml.dom.minidom as m; m.parse(sys.argv[1])'
step "lint"
pnpm run lint
step "typecheck"
pnpm run typecheck
step "build"
pnpm run build
step "test"
pnpm run test
step "browser tests"
# A runner of CI has no browser of Playwright yet; a developer machine is told to install it.
if [ -n "${CI:-}" ]; then
  pnpm --filter @gravionlabs/cartouche-web exec playwright install --only-shell chromium
fi
pnpm -r --workspace-concurrency=1 --if-present run e2e
# Last: the benchmarks measure time, so everything that can fail for another reason has run before.
step "performance budgets"
pnpm run perf
printf '\nverify: all checks passed\n'
