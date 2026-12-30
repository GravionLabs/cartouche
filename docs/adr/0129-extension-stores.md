# ADR 0129: The extension in the stores of VS Code

- Status: Proposed
- Date: 2026-12-30
- Issues: #129
- Amends: [ADR 0013](0013-versions-and-releases.md)

## Context

The extension can only be installed from the file of a release, without updates. VS Code installs from the Visual Studio Marketplace; VSCodium, Cursor and other forks install from Open VSX. Ariadne has decided the same question in its ADR 0032.

## Decision

1. **A release publishes the `.vsix` it carries** to both stores, after the GitHub release. No second package is built.
2. **Publisher `gravionlabs`** in both stores, shared with Ariadne. The tokens are the repository secrets `VSCE_PAT` and `OVSX_PAT`, and only the step that publishes to a store reads its token.
3. **A store without its secret is skipped** with a notice, so a release works before the secrets exist. A failed publish is a red job of its own; it neither undoes the release nor stops the other store. A second run skips a version that the store has.
4. **Versions 0.x are pre-releases** in both stores, as the package is packed as one. From 1.0.0 on the stable channel is used.
5. `vsce` and `ovsx` are development dependencies of `apps/vscode` with a locked version. `ovsx` is EPL-2.0; it runs in the release only and is not part of anything that is shipped.

## Consequences

- A version in a store cannot be replaced: a bad one is followed by a new release.
- The tokens run out, and then the job of the store fails until a person sets a new one.
- The guides name the stores only after the first version is there.

## Alternatives

- **Publishing before the GitHub release.** A version in a store would then exist without its release when a later step fails.
- **Trusted publishing with a short-lived token**, which `ovsx` offers. It would spare one secret, but the first version and Ariadne work with tokens; it can replace `OVSX_PAT` later.
