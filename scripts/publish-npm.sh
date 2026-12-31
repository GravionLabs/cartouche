#!/usr/bin/env bash
# Publishes the command of a release to npm, the job `npm` of .github/workflows/release.yml (docs/releasing.md).
# A version that npm has is skipped; any other failure fails.
#
#   scripts/publish-npm.sh <version> <folder with gravionlabs-cartouche-<version>.tgz>
set -euo pipefail

version=${1:?version}
folder=${2:?folder}
file=gravionlabs-cartouche-$version.tgz

# Away from the repository, whose package.json and settings are not for this.
cd "$folder"
[ -f "$file" ] || { echo "::error::$file is not in $folder."; exit 1; }

# A version that npm does not have is an E404, or with some npm no output at all. With --json the error is on stdout.
if found=$(npm view "@gravionlabs/cartouche@$version" version --json); then
  if [ -n "$found" ]; then
    echo "::notice::npm has $version already; nothing was published."
    exit 0
  fi
elif ! grep -q '"code": *"E404"' <<<"$found"; then
  printf '%s\n' "$found"
  echo "::error::Could not ask npm whether it has $version."
  exit 1
fi

# "./": without it npm reads a path as a repository on GitHub.
npm publish "./$file" --access public --provenance
