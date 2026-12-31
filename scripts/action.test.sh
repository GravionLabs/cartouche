#!/usr/bin/env bash
# The tests of scripts/action.sh with stand-ins for curl, git, npm and node, so that they need no release and no network.
# .github/workflows/action-test.yml runs them, and uses the action with the real ones.
# shellcheck disable=SC2016 # the single quotes keep "$" from the shell, which is what is tested
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

fail() {
  printf 'error: %s\n%s\n' "$1" "${out:-}" >&2
  exit 1
}
contains() { [[ "$1" == *"$2"* ]] || fail "expected \"$2\" in:"$'\n'"$1"; }
lacks() { [[ "$1" != *"$2"* ]] || fail "unexpected \"$2\" in:"$'\n'"$1"; }

mkdir -p "$work/bin" "$work/release" "$work/runner" "$work/repo"
echo 'the package' >"$work/release/cartouche.tgz"
# curl: writes the file of the release to --output, or says where "latest" leads.
cat >"$work/bin/curl" <<'STUB'
#!/usr/bin/env bash
while [ $# -gt 1 ]; do
  [ "$1" != --output ] || out=$2
  shift
done
echo "$1" >>"$STUB/urls"
case $1 in
  */releases/latest)
    [ "${LATEST_STATUS:-0}" -eq 0 ] || exit "$LATEST_STATUS"
    printf 'https://github.com/GravionLabs/cartouche/releases/tag/v9.8.7'
    ;;
  *) cp "$STUB/release/${1##*/}" "$out" ;;
esac
STUB
printf '#!/usr/bin/env bash\necho "$PWD" >"$STUB/installed"\n' >"$work/bin/npm"
# git: lists the tags of "$STUB/tags", as ls-remote writes them.
cat >"$work/bin/git" <<'STUB'
#!/usr/bin/env bash
echo "$* prompt=${GIT_TERMINAL_PROMPT:-}" >"$STUB/git.args"
[ "${GIT_STATUS:-0}" -eq 0 ] || exit "$GIT_STATUS"
while read -r tag; do printf '%040d\trefs/tags/%s\n' 0 "$tag"; done <"$STUB/tags"
STUB
# tagged <tag>...: the tags of the repository.
tagged() { printf '%s\n' "$@" >"$work/tags"; }
tagged v0.9.0
# node: the command. It records its arguments, one per line, and ends as the test says.
cat >"$work/bin/node" <<'STUB'
#!/usr/bin/env bash
# The script of the changed diagrams has tests of its own (scripts/action-diff.test.mjs).
if [[ $1 == */action-diff.mjs ]]; then
  echo "$CARTOUCHE_CLI" >"$STUB/diff.cli"
  exit "${DIFF_STATUS:-0}"
fi
shift
printf '%s\n' "$@" >"$STUB/$1.args"
if [ "$1" = lint ]; then exit "${LINT_STATUS:-0}"; else exit "${EXPORT_STATUS:-0}"; fi
STUB
chmod +x "$work/bin/"*
(cd "$work/release" && sha256sum cartouche.tgz >SHA256SUMS)

# Runs the script with the variables given as NAME=value; sets out and status.
run() {
  rm -f "${work:?}/urls" "${work:?}/installed" "${work:?}/lint.args" "${work:?}/export.args" \
    "${work:?}/summary" "${work:?}/output" "${work:?}/diff.cli" "${work:?}/git.args"
  status=0
  out=$(cd "$work/repo" && env PATH="$work/bin:$PATH" STUB="$work" RUNNER_TEMP="$work/runner" \
    GITHUB_STEP_SUMMARY="$work/summary" GITHUB_OUTPUT="$work/output" ACTION_REF= INPUT_FILES=a.uml.yaml \
    INPUT_VERSION= INPUT_MAX_WARNINGS= INPUT_OUT_DIR= INPUT_TO=svg INPUT_NAME='{name}' INPUT_THEME= INPUT_DIFF= "$@" \
    bash "$scripts/action.sh" 2>&1) || status=$?
}
urls() { cat "$work/urls"; }

# The release: the input, else the tag of the action, else the newest one of the major version, else the latest one.
# A 1.x.y is there, so that the input and the tag are seen to win over it.
tagged v1.5.0
run INPUT_VERSION=1.2.3 ACTION_REF=v4.5.6
[ "$status" -eq 0 ] || fail "ended with $status"
contains "$(urls)" /download/v1.2.3/cartouche.tgz
contains "$(urls)" /download/v1.2.3/SHA256SUMS
run INPUT_VERSION=v1.2.3
contains "$(urls)" /download/v1.2.3/cartouche.tgz
run ACTION_REF=v4.5.6
contains "$(urls)" /download/v4.5.6/cartouche.tgz
lacks "$(urls)" /releases/latest
[ ! -e "$work/git.args" ] || fail "the tags were looked up for a ref that names a release"

# As long as there is no release of the major version, the latest one.
tagged v0.9.0 v1.0.0-rc.1 v10.0.0 v1
for ref in '' main release/next 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce v1; do
  run ACTION_REF="$ref"
  contains "$(urls)" /download/v9.8.7/cartouche.tgz
done
# The newest release of the major version: by number, without pre-releases and without other major versions.
tagged v0.9.0 v1.9.0 v1.10.0 v1.10.1-rc.1 v1.11.0-rc.1 v1.2.30 v2.0.0 v10.99.0 v1
for ref in '' main release/next 8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce v1; do
  run ACTION_REF="$ref"
  [ "$status" -eq 0 ] || fail "ended with $status"
  contains "$(urls)" /download/v1.10.0/cartouche.tgz
  contains "$(urls)" /download/v1.10.0/SHA256SUMS
  lacks "$(urls)" /releases/latest
done
tagged v1.3.9 v1.3.10
run
contains "$(urls)" /download/v1.3.10/cartouche.tgz
# Without a token, and outside of the repository.
contains "$(cat "$work/git.args")" "-C $work/runner/cartouche."
contains "$(cat "$work/git.args")" "ls-remote --tags --refs https://github.com/GravionLabs/cartouche prompt=0"

# A look-up that fails names the way out, and nothing is installed.
tagged v0.9.0
for failure in GIT_STATUS=128 LATEST_STATUS=22; do
  run "$failure"
  [ "$status" -eq 1 ] || fail "$failure: ended with $status"
  contains "$out" 'input "version"'
  contains "$(cat "$work/summary")" 'input "version"'
  [ ! -e "$work/installed" ] || fail "$failure: installed"
  [ -z "$(ls -A "$work/runner")" ] || fail "$failure: a folder was left behind"
done

run INPUT_VERSION='1.2.3/../../x'
[ "$status" -eq 1 ] && [ ! -e "$work/urls" ] || fail "a version that is none was used"

# Installed outside of the working folder, and removed afterwards.
run
contains "$(cat "$work/installed")" "$work/runner/cartouche."
[ -z "$(ls -A "$work/runner")" ] || fail "the install was left behind"

# Lint alone without a folder of exports.
[ "$(cat "$work/lint.args")" = $'lint\n--format\ngithub\n--\na.uml.yaml' ] || fail "lint: $(cat "$work/lint.args")"
[ ! -e "$work/export.args" ] || fail "exports were checked without a folder"
[ "$(cat "$work/output")" = $'lint=passed\nexport=skipped' ] || fail "outputs: $(cat "$work/output")"

# The option reaches the command only when it is set.
run INPUT_MAX_WARNINGS=0
[ "$(cat "$work/lint.args")" = $'lint\n--format\ngithub\n--max-warnings=0\n--\na.uml.yaml' ] || fail "lint: $(cat "$work/lint.args")"
run INPUT_MAX_WARNINGS=3 INPUT_FILES=$'a.uml.yaml\nb.uml.yaml'
[ "$(cat "$work/lint.args")" = $'lint\n--format\ngithub\n--max-warnings=3\n--\na.uml.yaml\nb.uml.yaml' ] || fail "lint: $(cat "$work/lint.args")"
run INPUT_MAX_WARNINGS=
[ "$(cat "$work/lint.args")" = $'lint\n--format\ngithub\n--\na.uml.yaml' ] || fail "an empty option was passed: $(cat "$work/lint.args")"

# Values are arguments, never parts of a script; a glob reaches the command as it is, without empty lines.
run INPUT_FILES=$'  docs/*.uml.yaml  \r\n\n$(touch pwned).uml.yaml\n-x y.er.yaml' INPUT_OUT_DIR='$(touch pwned)' \
  INPUT_TO=md INPUT_NAME='{name}-{theme}' INPUT_THEME=dark
[ ! -e "$work/repo/pwned" ] || fail "a value ran as a script"
files=$'--\ndocs/*.uml.yaml\n$(touch pwned).uml.yaml\n-x y.er.yaml'
[ "$(cat "$work/lint.args")" = $'lint\n--format\ngithub\n'"$files" ] || fail "lint: $(cat "$work/lint.args")"
expected=$'export\n--to=md\n--out-dir=$(touch pwned)\n--name={name}-{theme}\n--theme=dark\n--check\n'"$files"
[ "$(cat "$work/export.args")" = "$expected" ] || fail "export: $(cat "$work/export.args")"

run INPUT_FILES=$' \n'
[ "$status" -eq 1 ] && [ ! -e "$work/urls" ] || fail "no file was accepted"

# Both checks run, and the step fails when one does; the log and the summary say which.
for case in '1 0 failed passed lint' '0 1 passed failed exports' '2 2 failed failed lint exports'; do
  read -r lint export lint_result export_result which <<<"$case"
  run INPUT_OUT_DIR=out LINT_STATUS="$lint" EXPORT_STATUS="$export"
  [ "$status" -eq 1 ] || fail "$case: ended with $status"
  [ -e "$work/export.args" ] || fail "$case: the exports were not checked"
  contains "$out" "failed: $which"
  contains "$(cat "$work/summary")" "| lint | $lint_result |"
  contains "$(cat "$work/summary")" "| exports | $export_result |"
done

# The changed diagrams: by default, with the installed command; "false" leaves them out, and a failure fails the step.
run
contains "$(cat "$work/diff.cli")" /node_modules/@gravionlabs/cartouche/dist/cli.js
run INPUT_DIFF=false
[ "$status" -eq 0 ] && [ ! -e "$work/diff.cli" ] || fail "diff=false drew"
run DIFF_STATUS=1
[ "$status" -eq 1 ] || fail "a failed diff ended with $status"
contains "$out" "failed: changed diagrams"
run INPUT_DIFF=yes
[ "$status" -eq 1 ] && [ ! -e "$work/urls" ] || fail "a diff that is neither true nor false was accepted"

# What the checks print of the branch is not read as commands.
run INPUT_OUT_DIR=out
contains "$out" '::stop-commands::'

# A file that differs from its checksum, or that the checksums do not name, is not installed.
right=$(sha256sum "$work/release/cartouche.tgz")
for sums in "$(printf '0%.0s' {1..64})  cartouche.tgz" "${right%% *}  other.tgz"; do
  echo "$sums" >"$work/release/SHA256SUMS"
  run
  [ "$status" -eq 1 ] || fail "a wrong checksum ended with $status"
  contains "$out" "does not match its SHA256SUMS"
  contains "$(cat "$work/summary")" "does not match its SHA256SUMS"
  [ ! -e "$work/installed" ] && [ ! -e "$work/lint.args" ] || fail "installed despite the checksum"
done

# With the real node, which the stand-ins above hide from the script.
node --test "$scripts/action-diff.test.mjs"

echo "the tests of the action passed"
