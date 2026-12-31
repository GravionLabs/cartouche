# Releasing

**Merging the release pull request into `main` publishes a release.** [partition](https://github.com/GravionLabs/partition) opens it, from a commit of `release/next` with green checks, once every issue of an open milestone with at least one Feature is closed and merged; a person starts one without a milestone with `partition release start GravionLabs/cartouche`. A person merges it, with a merge commit. Nobody edits a version. The workflow is [`release.yml`](../.github/workflows/release.yml), the decision [ADR 0013](adr/0013-versions-and-releases.md).

## What a release has

| What | Where |
| :-- | :-- |
| the [desktop app](desktop.md#installers) for macOS, Windows and Linux | GitHub release |
| the [update files](#update-files) of the desktop app, each with its signature, and `latest.json` | GitHub release |
| the VS Code extension, `cartouche-vscode-<version>.vsix` | GitHub release; the same file on the Visual Studio Marketplace and Open VSX, once [their secrets](#publish-the-extension-to-the-stores) are set |
| the command, `gravionlabs-cartouche-<version>.tgz`, and the same file as `cartouche.tgz` | GitHub release; the same file as `@gravionlabs/cartouche` on npm, once [npm is switched on](#publish-the-package-to-npm) |
| `SHA256SUMS`, with an attestation of each file it lists, and the list of the dependencies, `sbom.spdx.json` | GitHub release |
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

1. The version is determined, the gate runs with the whole set of its tests (`scripts/verify.sh --whole`: the flow in VS Code for every kind of diagram, axe on every view in every theme), and extension, command, installers and image are built and tested, all of them, whatever changed.
2. Only when all of that is green, the image is pushed.
3. The GitHub release is written as a draft with all files and then published. That creates the tag `v<version>`.
4. The extension of the release goes to the Visual Studio Marketplace and to Open VSX, each in its own job ([ADR 0129](adr/0129-extension-stores.md)). A store without its secret is skipped with a notice.
5. Beside them, the job `npm` publishes the `.tgz` of the command to npm, with a provenance statement.
6. Beside them, the job "Check what users get" tries the release as a user does, with [`scripts/check-release.sh`](../scripts/check-release.sh): it pulls the image of the version without a login and starts it, installs the command from the [address of the guide](guide/command-line.md#install) and compares `cartouche --version` with the tag, and verifies the checksum and the attestation of every file that `SHA256SUMS` lists. `SHA256SUMS` itself and the image have no attestation.

When something fails, use "Re-run failed jobs" (for the [update files](#when-the-update-files-fail) see below): before step 3 there is no release and no tag. When a store or npm fails, the release is out already; the second run publishes only what it does not have. It takes the file of the first run, which is kept for seven days; after that the next release publishes. A tag cannot be moved or deleted, so a bad release is followed by a new one.

### Update files

With these files an installed app [updates itself](desktop.md#updates). `tauri bundle` makes and signs them, only in a run that publishes: [`tauri.updates.conf.json`](../apps/desktop/src-tauri/tauri.updates.conf.json) switches them on, so no other build needs the key.

| Target | Update file | Name in `latest.json` |
| :-- | :-- | :-- |
| macOS, Apple silicon | `Cartouche_<version>_aarch64.app.tar.gz` | `darwin-aarch64` |
| macOS, Intel | `Cartouche_<version>_x64.app.tar.gz` | `darwin-x86_64` |
| Windows | `Cartouche_<version>_x64-setup.exe`, the installer itself | `windows-x86_64` |
| Linux, AppImage | `Cartouche_<version>_amd64.AppImage`, the AppImage itself | `linux-x86_64-appimage` |

Beside each file lies its signature, `<file>.sig`. `latest.json` has the version and, for each target, the address of the file in this release and the signature. [`scripts/update-files.mjs`](../scripts/update-files.mjs) writes it, and all of these files are in `SHA256SUMS`. There is no `linux-x86_64`: an app installed from the `.deb` would take that entry, and get the AppImage as its update.

The app looks at `releases/latest/download/latest.json` and trusts only the public key in `plugins.updater` of [`tauri.conf.json`](../apps/desktop/src-tauri/tauri.conf.json). The script verifies each signature against that key twice: in the job of each installer, before anything is public, and in the job that publishes the release, before it does.

### When the update files fail

Nothing is released yet. The message names the file or the secret:

- **Missing for the signature of the update files**: a [secret](#sign-the-update-files) is not set. Set it, then "Re-run failed jobs".
- **is signed with another key**: `TAURI_SIGNING_PRIVATE_KEY` is not the key of `plugins.updater.pubkey`. Set the right one from the password manager, then "Re-run failed jobs". Never change the public key to make it fit: apps that are installed trust only the old one.
- **failed to decode secret key**, from `tauri bundle`: the key is damaged or `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` is not its password. Set both again, then "Re-run failed jobs".
- **does not fit its signature**, **is signed as version …**, **is missing** or **tauri bundle made no …**: a build went wrong. When "Re-run all jobs" gives the same, Tauri names or signs its files differently now, and `scripts/update-files.mjs` has to follow.

### When the check of the release fails

The release is out already; the red job says that users cannot install it, or not completely. Run the check by hand, with Docker, npm and a signed-in `gh`, to see it again:

```sh
scripts/check-release.sh <version>
```

Its last line names what failed:

- **image**: when the pull asks for a login, the package is private: [make it public](#make-the-image-public), as after the first release. A registry or runner that did not answer passes with "Re-run failed jobs".
- **command**: the address of the guide leads to the release that is marked "Latest". When that is not this one, mark it (`gh release edit v<version> --latest --repo GravionLabs/cartouche`) and re-run the job. After a newer release the address leads to that one, so this part no longer passes for an older version. A tarball that does not install needs a fix and a new release.
- **files**: a download that failed passes on a re-run. A file that differs from `SHA256SUMS` or has no attestation is not to be trusted: find out who changed the release, and follow it with a new one.

A tag cannot be moved or deleted: what is wrong in the files is fixed by the next release.

## A new major version

Without the input `version` and a tag of a release, [the action](guide/command-line.md#in-github-actions) installs the newest release of its own major version, `major` in [`scripts/action.sh`](../scripts/action.sh). A new major version raises it, in a change that is part of its first release; until that release is out, the action installs the latest one.

## Keep the files of the release

Each release adds its folder `testdata/v<version>/`, with which the gate checks that the release's files stay readable ([ADR 0014](adr/0014-changes-of-version-1-until-1-0.md)). The files of a folder are never edited. After the release, in a pull request into `release/next`, with its tag fetched:

```sh
node scripts/release-testdata.mjs v<version>
pnpm --filter @gravionlabs/cartouche test releases
```

The script writes `files/` from the samples at the tag, `expected/` as a copy of them, and a `README.md`. It refuses a folder that exists and a tag that does not exist. The static part of the gate names each release tag `v<version>` that has no folder yet, with that command: as a warning annotation in GitHub Actions, as a hint elsewhere. It is a hint only: it never fails the gate, also without tags or when git fails. Releases do not wait for the folder. If the kinds of the release are new, add them to `KINDS_ADDED` in [`releases.spec.ts`](../packages/cartouche/test/releases.spec.ts), under the first release that had them, even when that release has no sample of the kind.

A kind that the release had but that has no sample in its `samples/` folder is not covered by the script. Copy its files by hand from the tag into `files/` and `expected/` (`git show <tag>:<path>`), leave out a file that is invalid on purpose, and name their origin in the README of the folder, like [that of 0.3.0](../testdata/v0.3.0/README.md).

Where the test says that a file is written differently, check that nothing of the file gets lost, and put the new text into `expected/`. Then say why in the README of the folder, like [that of 0.2.0](../testdata/v0.2.0/README.md). A file that can no longer be read is not adapted: the test fails, and it is reported as a bug.

## When what is built

An installer costs many runner minutes, and all repositories of the account share the runners. So outside of a release only what somebody needs is built, and nothing is published. The files are artifacts of the run for seven days.

| When | What |
| :-- | :-- |
| a push to `main`, the merge of the release pull request | everything, published |
| a pull request that changes how something is packed | the parts it concerns, on each of its pushes |
| the label `build:installers` on a pull request | the four installers of the desktop app, once, for its present head |
| Actions → Release → "Run workflow", for any branch | everything, or with "Only the installers" those |

The files that say how something is packed are listed in [`scripts/release-parts.mjs`](../scripts/release-parts.mjs), with the parts each one concerns: `tauri.macos.conf.json` the two macOS installers, `Dockerfile` the image. The source of the desktop app is not among them; [`desktop.yml`](../.github/workflows/desktop.yml) builds and starts the app for it.

**Set the label on the release pull request before you merge it.** It holds everything since the last release, so it builds nothing by itself, and a fault that only the packaging on macOS or Windows shows would otherwise be found by the release. The label starts `release.yml` on the branch, and its jobs show in the checks of the pull request. To build again after a push, remove the label and set it again. That takes the triage role. A branch in a fork cannot be built this way.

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

### Sign the update files

A release needs both secrets and fails without them. Only the step that packs the installers gets them, and only in a run that publishes:

`TAURI_SIGNING_PRIVATE_KEY` (the content of the key file), `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

```sh
gh secret set TAURI_SIGNING_PRIVATE_KEY --repo GravionLabs/cartouche   # asks for the value
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo GravionLabs/cartouche
```

The key was made with `tauri signer generate` (#764) and belongs to this app alone. It and its password are also in the password manager of the owner. When they are lost, no installed app can be updated any more: a new key needs a new public key in `tauri.conf.json`, and every user has to install the next version by hand.

### Publish the extension to the stores

Both stores know the extension as `gravionlabs.cartouche-vscode`. The publisher and the namespace are shared with Ariadne, so they are made once.

1. **Visual Studio Marketplace:** create the publisher `gravionlabs` in the [management page](https://marketplace.visualstudio.com/manage). Under **Trusted Publishing** create a policy with the repository owner `GravionLabs`, the repository `cartouche` and the workflow file `release.yml`, and leave the environment empty. No token is needed.
2. **Open VSX:** sign in to [open-vsx.org](https://open-vsx.org) with GitHub, sign the publisher agreement in the settings, create an access token there, and with it the namespace: `pnpm --filter cartouche-vscode exec ovsx create-namespace gravionlabs` asks for the token.
3. Switch the Marketplace on with a variable, and store the token of Open VSX as a secret; the second command asks for the value:

   ```sh
   gh variable set PUBLISH_MARKETPLACE --body true --repo GravionLabs/cartouche
   gh secret set OVSX_PAT --repo GravionLabs/cartouche
   ```

The next release publishes the extension. Every version, also 0.x, goes to the regular channel. When the Marketplace refuses the first version because it does not know the extension yet, upload the `.vsix` of the release once in the management page; later releases need no such step. A token of Open VSX that has run out makes its job fail: make a new one, set the secret again and re-run the job.

### Publish the package to npm

`@gravionlabs/cartouche` is on npm since 0.9.0, published by hand. The job uses trusted publishing, so there is no token.

1. On [npmjs.com](https://www.npmjs.com/package/@gravionlabs/cartouche/access), in the settings of the package under **Trusted Publisher**, choose GitHub Actions: owner `GravionLabs`, repository `cartouche`, workflow `release.yml`, no environment.
2. Switch the job on:

   ```sh
   gh variable set PUBLISH_NPM --body true --repo GravionLabs/cartouche
   ```

The next release publishes the package. A version on npm cannot be replaced: a bad one is followed by a new release.
