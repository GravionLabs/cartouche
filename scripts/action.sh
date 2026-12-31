#!/usr/bin/env bash
# What the action of action.yml does: installs the command of a release, checks its checksum, lints the diagrams and,
# with a folder of exports, checks them, and in a run for a pull request draws the changed diagrams
# (scripts/action-diff.mjs). It runs in the folder of the diagrams.
# It reads ACTION_REF (the ref the action is used with) and the inputs INPUT_FILES, INPUT_VERSION,
# INPUT_MAX_WARNINGS, INPUT_OUT_DIR, INPUT_TO, INPUT_NAME, INPUT_THEME and INPUT_DIFF, and passes EVENT_PATH on; it writes GITHUB_OUTPUT and
# GITHUB_STEP_SUMMARY when they are set.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)

repository=https://github.com/GravionLabs/cartouche
releases=$repository/releases
# The major version of this action. A new one raises it (docs/releasing.md).
major=1
semver='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'
summary=${GITHUB_STEP_SUMMARY:-/dev/null}
output=${GITHUB_OUTPUT:-/dev/null}

fail() {
  printf '::error::%s\n' "$1"
  printf '**Cartouche:** %s\n' "$1" >>"$summary"
  exit 1
}
download() { curl --fail --silent --show-error --location --retry 3 --proto '=https' "$@"; }
# Outside of the working folder, so that neither the git settings nor the files of the repository take part. No token is
# needed, and git does not ask for one.
release_tags() { GIT_TERMINAL_PROMPT=0 git -C "$work" ls-remote --tags --refs "$repository"; }
# Reads such a list of tags; prints the newest version of the major version "$1", nothing when there is none.
# Pre-releases do not count.
newest_of_major() {
  sed -n "s|^.*[[:space:]]refs/tags/v\($1\.[0-9]*\.[0-9]*\)\$|\1|p" | sort -t. -k2,2n -k3,3n | tail -n 1
}

# One file or glob per line; the command expands the globs, not the shell.
files=()
while IFS= read -r line || [ -n "$line" ]; do
  line=${line#"${line%%[![:space:]]*}"}
  line=${line%"${line##*[![:space:]]}"}
  [ -z "$line" ] || files+=("$line")
done <<<"${INPUT_FILES:-}"
[ ${#files[@]} -gt 0 ] || fail 'The input "files" names no file.'

diff=${INPUT_DIFF:-true}
[[ $diff == true || $diff == false ]] || fail 'The input "diff" is not true or false.'

# Also where the command is installed; outside of the working folder, so that nothing of the repository takes part.
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/cartouche.XXXXXX")
trap 'rm -rf "${work:?}"' EXIT

# The input, else the tag the action is used with, else the newest release of the major version, and as long as there
# is none, the latest release.
version=${INPUT_VERSION:-}
if [ -n "$version" ]; then
  version=${version#v}
  [[ $version =~ $semver ]] || fail 'The input "version" is not a version such as 1.2.3.'
elif [[ ${ACTION_REF:-} == v* && ${ACTION_REF#v} =~ $semver ]]; then
  version=${ACTION_REF#v}
else
  # Resolved once, so that both files come from the same release.
  unknown='The release to install could not be looked up. Name one with the input "version", such as 1.2.3.'
  tags=$(release_tags) || fail "$unknown"
  version=$(newest_of_major "$major" <<<"$tags")
  if [ -z "$version" ]; then
    latest=$(download --output /dev/null --write-out '%{url_effective}' "$releases/latest") || fail "$unknown"
    version=${latest##*/tag/v}
    [[ $version =~ $semver ]] || fail "$unknown"
  fi
fi

echo "cartouche $version"
for file in cartouche.tgz SHA256SUMS; do
  download --output "$work/$file" "$releases/download/v$version/$file" ||
    fail "$file of release v$version could not be downloaded."
done
expected=$(awk '$2 == "cartouche.tgz" || $2 == "*cartouche.tgz" { print $1 }' "$work/SHA256SUMS")
actual=$(sha256sum "$work/cartouche.tgz")
[ -n "$expected" ] && [ "${actual%% *}" = "$expected" ] ||
  fail "cartouche.tgz of release v$version does not match its SHA256SUMS."
(
  cd "$work"
  echo '{}' >package.json
  npm install --ignore-scripts --no-audit --no-fund --loglevel=error ./cartouche.tgz
) || fail "The command of release v$version could not be installed."
cli=$work/node_modules/@gravionlabs/cartouche/dist/cli.js

# The log of the checks holds names and texts of the branch: the runner reads no command in it meanwhile. The token is
# one that the branch cannot know.
token=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
quoted() {
  local status=0
  printf '::stop-commands::%s\n' "$token"
  "$@" || status=$?
  printf '\n::%s::\n' "$token"
  return "$status"
}

# Both checks run, also when the first one fails. "--" keeps a file from being read as an option.
lint=passed
status=0
# Passed only when set: a release that does not know the option fails with it otherwise.
lint_options=()
[ -z "${INPUT_MAX_WARNINGS:-}" ] || lint_options+=(--max-warnings="$INPUT_MAX_WARNINGS")
# The annotations on standard output are commands, escaped by the command; its messages on standard error are not.
node "$cli" lint --format github ${lint_options[@]+"${lint_options[@]}"} -- "${files[@]}" </dev/null 2>"$work/lint.err" || status=$?
[ ! -s "$work/lint.err" ] || quoted cat "$work/lint.err"
[ "$status" -eq 0 ] || lint=failed
export=skipped
if [ -n "${INPUT_OUT_DIR:-}" ]; then
  export=passed
  # "--option=value" also takes a value that starts with "-".
  options=(--to="${INPUT_TO:-svg}" --out-dir="$INPUT_OUT_DIR")
  [ -z "${INPUT_NAME:-}" ] || options+=(--name="$INPUT_NAME")
  [ -z "${INPUT_THEME:-}" ] || options+=(--theme="$INPUT_THEME")
  status=0
  quoted node "$cli" export "${options[@]}" --check -- "${files[@]}" </dev/null || status=$?
  [ "$status" -eq 0 ] || export=failed
fi

# Not part of the checks: a difference of diagrams fails nothing, a missing history of the base does.
drawn=
if [ "$diff" = true ]; then
  CARTOUCHE_CLI=$cli node "$scripts/action-diff.mjs" </dev/null || drawn=failed
fi

printf 'lint=%s\nexport=%s\n' "$lint" "$export" >>"$output"
printf '### Cartouche %s\n\n| Check | Result |\n| :-- | :-- |\n| lint | %s |\n| exports | %s |\n' \
  "$version" "$lint" "$export" >>"$summary"
echo "lint: $lint, exports: $export"
failed=()
[ "$lint" != failed ] || failed+=(lint)
[ "$export" != failed ] || failed+=(exports)
[ "$drawn" != failed ] || failed+=('changed diagrams')
if [ ${#failed[@]} -gt 0 ]; then
  printf '::error::Cartouche: failed: %s\n' "${failed[*]}"
  exit 1
fi
