# ADR 0013: Versions and releases

- Status: Accepted
- Date: 2026-12-25
- Issues: #128, #49, #89, #129
- Builds on: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0004](0004-desktop-shell.md)

## Context

A push to `main` published only the site. The desktop app, the VS Code extension, the command and the container image could only be built by hand, and all packages have the version 0.0.0. Ariadne and Nixe release from GitVersion and the shared actions of GravionLabs/ci. The tag ruleset forbids moving or deleting a version tag, so a wrong one stays.

## Decision

1. **Every push to `main` is a release.** `main` receives only the release pull request, so the owner decides about a release by merging it.
2. **One version for everything**, from GitVersion and the Conventional Commits, starting at 0.1.0. It is passed to each build and never committed; the packages stay at 0.0.0. The extension gets major.minor.patch only, as VS Code takes nothing else.
3. **Build everything first, publish last.** Extension, command, installers and image are built and tested before anything is public. Then the image is pushed, and last the GitHub release is published, which creates the tag on the commit that was built.
4. **The same builds run without publishing** on pull requests that change the packing and by hand on any branch.
5. **Installers:** `.dmg` for both Mac architectures, an NSIS `.exe`, `.deb` and `.AppImage`. No MSI and no RPM: neither takes a version with a suffix, so a trial run could not build what a release builds.
6. **The macOS app is signed when the Apple secrets exist**, otherwise the run warns. Some of them alone are an error. The secrets reach only the step that packs the finished app (`tauri bundle`), not the build with its dependencies. Windows installers are not signed.
7. **The command is attached under a fixed name too** (`cartouche.tgz`), so that one address always installs the newest.

## Consequences

- A merge into `main` cannot be a rehearsal; the run by hand is.
- A release needs the slowest build, the installers, and one failing system stops all of it.
- With the first release users hold files, so the rule for changes of the formats (#404) becomes urgent.
- Updates inside the app (#50) need `latest.json` with signed update files. The workflow writes them since #765, and a release fails without the secrets that sign them.

## Alternatives

- **`tauri-app.yml` or `docker-package.yml` of GravionLabs/ci.** Each creates and publishes the release by itself, so the two cannot share one, and the first expects the app at the root of the repository. The actions below them are used where they fit.
- **A draft release at the start that the builds upload to**, as in Nixe. It leaves a tag or a half-filled draft when a build fails.
- **A release by a tag pushed by hand.** Somebody would have to choose the number that the commits already give.
