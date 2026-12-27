# Releasing

**Merging the release pull request into `main` publishes a release.** [partition](https://github.com/GravionLabs/partition) opens it, from a commit of `release/next` with green checks, once every issue of an open milestone with at least one Feature is closed and merged; a person starts one without a milestone with `partition release start GravionLabs/cartouche`. A person merges it, with a merge commit. Nobody edits a version. The workflow is [`release.yml`](../.github/workflows/release.yml), the decision [ADR 0013](adr/0013-versions-and-releases.md).

## What a release has

| What | Where |
| :-- | :-- |
| the [desktop app](desktop.md#installers) for macOS, Windows and Linux | GitHub release |
| the VS Code extension, `cartouche-vscode-<version>.vsix` | GitHub release |
| the command, `gravionlabs-cartouche-<version>.tgz`, and the same file as `cartouche.tgz` | GitHub release |
| `SHA256SUMS`, attested, and the list of the dependencies, `sbom.spdx.json` | GitHub release |
| the [web app as an image](self-hosting.md), for amd64 and arm64 | `ghcr.io/gravionlabs/cartouche` |

[The action](guide/command-line.md#in-github-actions) (`action.yml`) downloads `cartouche.tgz` and `SHA256SUMS` by these names, so both stay.

The version comes from the Conventional Commits since the last tag (`GitVersion.yml`), the notes from the same commits (`cliff.toml`). The first release is 0.1.0.

### See the notes

After `pnpm install`, in a full clone with its tags, at the root of the repository:

```sh
apps/vscode/node_modules/.bin/git-cliff v0.1.0..v0.2.0 --strip header
```

This shows the notes of a range. For the first release the range starts at the first commit: `"$(git rev-list --max-parents=0 HEAD)..v0.1.0"`. The notes of the next release, before it exists, are `--unreleased --tag v<version> --strip header` in place of the range.

Each commit is one entry. Its type chooses the group, and the groups are in this order: Features, Bug Fixes, Performance, Documentation, Refactoring, Reverts, Security. A `build`, `chore`, `ci`, `style` or `test` commit is left out, unless its text mentions security. The changelog of the VS Code extension has the same groups.

## How it runs

1. The version is determined, the gate runs, and extension, command, installers and image are built and tested.
2. Only when all of that is green, the image is pushed.
3. The GitHub release is written as a draft with all files and then published. That creates the tag `v<version>`.

When something fails, use "Re-run failed jobs": before step 3 there is no release and no tag. A tag cannot be moved or deleted, so a bad release is followed by a new one.

## Keep the files of the release

Each release adds its folder `testdata/v<version>/`, with which the gate checks that the release's files stay readable ([ADR 0014](adr/0014-changes-of-version-1-until-1-0.md)). The files of a folder are never edited. After the release, in a pull request into `release/next`, with its tag fetched:

```sh
v=v<version>
mkdir -p "testdata/$v/files" "testdata/$v/expected"
git ls-tree --name-only "$v" samples/ | grep '\.yaml$' |
  while read -r file; do git show "$v:$file" > "testdata/$v/files/${file##*/}"; done
cp "testdata/$v/files/"*.yaml "testdata/$v/expected/"
pnpm --filter @gravionlabs/cartouche test releases
```

Where the test says that a file is written differently, check that nothing of the file gets lost, and put the new text into `expected/`. Add a `README.md` like [that of 0.1.0](../testdata/v0.1.0/README.md).

## Try it without a release

A pull request that changes how something is packed runs the same builds. For any branch, choose Actions → Release → "Run workflow". The files are artifacts of the run for seven days; nothing is published.

## Set up once

### Make the image public

GitHub creates the package as private at the first release. Open the package `cartouche` in the packages of GravionLabs → Package settings → Change visibility → Public. Then this works without a login:

```sh
docker pull ghcr.io/gravionlabs/cartouche:latest
```

### Sign the macOS app

Without the secrets the run warns, and the app is not signed. With all six it is signed and notarized; with only some of them the run fails. They are the same as in Nixe:

`APPLE_CERTIFICATE` (Base64 of the .p12), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_API_ISSUER`, `APPLE_API_KEY` (the id), `APPLE_API_KEY_CONTENT` (the .p8)

```sh
gh secret set APPLE_CERTIFICATE --repo GravionLabs/cartouche   # asks for the value
```

## Not part of it yet

npm (#89), the marketplaces of VS Code (#129) and updates inside the desktop app (#50).
