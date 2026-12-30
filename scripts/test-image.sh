#!/usr/bin/env bash
# Builds the image of the web app, starts it with compose.yaml and checks page, health and headers.
# Without Docker it says so and is skipped. Not part of scripts/verify.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! docker info >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "test-image: SKIPPED: Docker with Compose is not available (not installed, or the daemon does not run)."
  exit 0
fi

# Names of its own, so that a running Cartouche and its image stay as they are.
project="cartouche-test-$$"
export CARTOUCHE_IMAGE="$project:test"
export CARTOUCHE_PORT=0 # any free port
export BASE_HREF=/cartouche/
work="$(mktemp -d)"
compose() { docker compose --project-name "$project" --file compose.yaml "$@"; }
cleanup() {
  compose down >/dev/null 2>&1 || true
  docker image rm "$CARTOUCHE_IMAGE" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "test-image: FAILED: $1" >&2
  compose logs >&2 || true
  exit 1
}

compose up --detach --build --wait || fail "the image did not build or did not become healthy"
url="http://$(compose port cartouche 8080)"

# get <path> [curl options]: the status goes to $status, the headers and the body to files.
get() {
  local path="$1"
  shift
  status="$(curl -sS --max-time 10 -D "$work/headers" -o "$work/body" -w '%{http_code}' "$@" "$url$path")"
}
expect_status() { [[ "$status" == "$1" ]] || fail "$2: status $status, expected $1"; }
header() { grep -i "^$1:" "$work/headers" | cut -d' ' -f2- | tr -d '\r' || true; }
expect_header() { [[ "$(header "$1")" == *"$2"* ]] || fail "$3: header $1 is '$(header "$1")', expected '$2'"; }
expect_body() { grep -qF -- "$1" "$work/body" || fail "$2: the body lacks '$1'"; }
security_headers() {
  expect_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src" "$1"
  expect_header Content-Security-Policy "object-src 'none'" "$1"
  expect_header X-Content-Type-Options nosniff "$1"
  expect_header Referrer-Policy no-referrer "$1"
  expect_header Permissions-Policy "camera=()" "$1"
}

get /
expect_status 200 page
expect_body '<app-root>' page
expect_body "<base href=\"$BASE_HREF\"" page
expect_header Content-Type text/html page
expect_header Cache-Control no-cache page
security_headers page
etag="$(header ETag)"
main="$(grep -o 'main-[A-Za-z0-9_-]*\.js' "$work/body" | head -n 1)"
[[ -n "$main" ]] || fail "page: no script main-<hash>.js"

get / -H "If-None-Match: $etag"
expect_status 304 "unchanged page"

get /dev/cards
expect_status 200 "route of the app"
expect_body '<app-root>' "route of the app"
expect_header Cache-Control no-cache "route of the app"

get "/$main" -H 'Accept-Encoding: gzip'
expect_status 200 "hashed script"
expect_header Cache-Control immutable "hashed script"
expect_header Content-Type javascript "hashed script"
expect_header Content-Encoding gzip "hashed script"
security_headers "hashed script"

get /theme-boot.js
expect_status 200 "script without a hash"
expect_header Cache-Control no-cache "script without a hash"

for wasm in tree-sitter-c_sharp web-tree-sitter; do
  get "/wasm/$wasm.wasm" -H 'Accept-Encoding: gzip'
  expect_status 200 "$wasm.wasm"
  expect_header Content-Type application/wasm "$wasm.wasm"
  expect_header Content-Encoding gzip "$wasm.wasm"
done

get /main-MISSING0.js
expect_status 404 "missing file"
expect_header Cache-Control no-cache "missing file"
security_headers "missing file"

get /health
expect_status 200 health
expect_body '{"status":"ok"}' health
expect_header Content-Type application/json health
expect_header Cache-Control no-store health
security_headers health

container="$(compose ps --quiet cartouche)"
inspect() { docker inspect --format "$1" "$container"; }
[[ "$(compose exec -T cartouche id -u)" != 0 ]] || fail "the container runs as root"
[[ "$(inspect '{{.HostConfig.ReadonlyRootfs}}')" == true ]] || fail "the file system is not read-only"
[[ "$(inspect '{{.HostConfig.CapDrop}}')" == '[ALL]' ]] || fail "capabilities are not dropped"
[[ "$(inspect '{{.HostConfig.RestartPolicy.Name}}')" =~ ^(no)?$ ]] || fail "there is a restart policy"

echo "test-image: all checks passed"
