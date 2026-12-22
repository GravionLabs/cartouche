#!/usr/bin/env bash
# Runs once, when the container is created: installs what depends on the lockfile.
set -euo pipefail
cd "$(dirname "$0")/.."

# New volumes belong to root; the user of the container installs into them.
sudo chown "$(id -u):$(id -g)" node_modules apps/*/node_modules packages/*/node_modules /home/node/.pnpm-store

pnpm install --frozen-lockfile
# The browser of the tests, with the system libraries it needs.
pnpm --filter @gravionlabs/cartouche-web exec playwright install --with-deps chromium
