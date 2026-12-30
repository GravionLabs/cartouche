#!/usr/bin/env bash
# Checks that users get a published release (docs/releasing.md, "When the check of the release fails"): the image of
# that version can be pulled without a login and starts, the address the guide names installs that version of the
# command, and the files that SHA256SUMS lists are unchanged and attested. It needs no secret, only Docker, npm, curl and
# a `gh` that is signed in (in Actions the token of the run), and it changes nothing of the release.
#
#   scripts/check-release.sh <version>       for example 1.2.3 or v1.2.3
#
# All three checks run, also when one of them fails; then it ends with 1.
set -euo pipefail

version=${1:-}
version=${version#v}
if [ $# -ne 1 ] || [[ ! $version =~ ^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.+-]+)?$ ]]; then
  echo 'usage: check-release.sh <version>' >&2
  exit 2
fi

repo=GravionLabs/cartouche
image=ghcr.io/gravionlabs/cartouche:$version
releases=https://github.com/$repo/releases
# The address of docs/guide/command-line.md, Install. It can still lead to the release before for a short while.
address=$releases/latest/download/cartouche.tgz

work=$(mktemp -d)
container=cartouche-check-release-$$
cleanup() {
  # Also after an interrupted start; without a container there is nothing to do.
  docker rm --force "$container" >/dev/null 2>&1 || true
  rm -rf "${work:?}"
}
trap cleanup EXIT

fail() {
  echo "check-release: FAILED: $1" >&2
  exit 1
}

check_image() {
  # An empty configuration holds no login. It would also lose the context that says where the daemon is, so keep that.
  if [ -z "${DOCKER_HOST:-}" ]; then
    DOCKER_HOST=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null) || DOCKER_HOST=
    if [ -n "$DOCKER_HOST" ]; then export DOCKER_HOST; else unset DOCKER_HOST; fi
  fi
  export DOCKER_CONFIG=$work/docker
  mkdir "$DOCKER_CONFIG"
  docker pull "$image" || fail "$image cannot be pulled without a login"
  # As docs/self-hosting.md starts it, on any free port.
  docker run --detach --name "$container" --publish 127.0.0.1::8080 --read-only --tmpfs /tmp "$image" >/dev/null ||
    fail "$image does not start"
  local try port
  for try in {1..30}; do
    if port=$(docker port "$container" 8080/tcp) &&
      curl --silent --fail --max-time 5 --output /dev/null "http://${port%%$'\n'*}/health"; then
      echo "check-release: $image starts and answers"
      return
    fi
    sleep 1
  done
  docker logs "$container" >&2 || true
  fail "$image does not answer /health after $try tries"
}

check_command() {
  local try got=
  for try in {1..6}; do
    # A cache of its own for each try: npm must ask the address again.
    rm -rf "${work:?}/npm" "${work:?}/cache"
    got=
    if npm install --global --prefix "$work/npm" --cache "$work/cache" "$address" &&
      got=$("$work/npm/bin/cartouche" --version) && [ "$got" = "$version" ]; then
      echo "check-release: $address installs $version"
      return
    fi
    if [ "$try" -lt 6 ]; then
      echo "check-release: try $try: cartouche --version is '$got', not '$version'; waiting" >&2
      sleep 20
    fi
  done
  fail "$address does not install version $version (cartouche --version: '$got')"
}

check_files() {
  local files=$work/files base=$releases/download/v$version hash name failed=0 count=0
  mkdir "$files"
  curl --silent --show-error --fail --location --retry 3 --output "$files/SHA256SUMS" "$base/SHA256SUMS" ||
    fail "the release v$version has no SHA256SUMS to download"
  # SHA256SUMS itself is not attested, the files it lists are.
  while read -r hash name; do
    name=${name#\*}
    [[ -n $hash && $name =~ ^[0-9A-Za-z_][0-9A-Za-z._+-]*$ ]] || fail "SHA256SUMS has an unexpected line: $hash $name"
    count=$((count + 1))
    if ! curl --silent --show-error --fail --location --retry 3 --output "$files/$name" "$base/$name"; then
      echo "check-release: $name cannot be downloaded" >&2
      failed=1
    elif ! (cd "$files" && echo "$hash  $name" | sha256sum --check --status); then
      echo "check-release: $name differs from its line of SHA256SUMS" >&2
      failed=1
    elif ! gh attestation verify "$files/$name" --repo "$repo" </dev/null; then
      echo "check-release: $name has no attestation that verifies" >&2
      failed=1
    fi
  done <"$files/SHA256SUMS"
  [ "$count" -gt 0 ] || fail "SHA256SUMS lists no file"
  [ "$failed" = 0 ] || fail "not every file of v$version is as it was built"
  echo "check-release: the $count files of v$version are unchanged and attested"
}

failures=()
for check in image command files; do
  # A subshell of its own that ends at its first error; `if` or `||` would switch `set -e` off in it.
  set +e
  (
    set -e
    "check_$check"
  )
  status=$?
  set -e
  [ "$status" = 0 ] || failures+=("$check")
done

if [ ${#failures[@]} -gt 0 ]; then
  echo "check-release: v$version: failed: ${failures[*]}" >&2
  exit 1
fi
echo "check-release: v$version: all checks passed"
