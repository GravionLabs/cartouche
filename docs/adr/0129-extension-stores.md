# ADR 0129: The extension in the stores of VS Code

- Status: Accepted
- Date: 2026-12-30
- Issues: #129
- Amends: [ADR 0013](0013-versions-and-releases.md)

## Context

The extension can only be installed from the file of a release, without updates. VS Code installs from the Visual Studio Marketplace; VSCodium, Cursor and other forks install from Open VSX. Ariadne has decided the same question in its ADR 0032.

## Decision

1. **A release publishes the `.vsix` it carries** to both stores, after the GitHub release. No second package is built.
2. **Publisher `gravionlabs`** in both stores, shared with Ariadne.
   - **Marketplace: trusted publishing.** A policy of the publisher names this repository and `release.yml`; `vsce publish --oidc` gets a token for this run from GitHub, and no token is stored. Only this job may ask for one.
   - **Open VSX: the repository secret `OVSX_PAT`**, which only the step that publishes reads.
3. **A store that is not set up is skipped**, so a release works before that: the Marketplace without the variable `PUBLISH_MARKETPLACE`, Open VSX without its secret. A failed publish is a red job of its own; it neither undoes the release nor stops the other store. A second run skips a version that the store has.
4. **Every version is a regular release** in both stores, also 0.x. Until 0.8.0 the versions 0.x were pre-releases; the owner changed that on 2026-12-30, because VS Code then warns everyone who installs the extension. That Cartouche is below 1.0 says enough about [the formats](0014-changes-of-version-1-until-1-0.md).
5. `vsce` and `ovsx` are development dependencies of `apps/vscode` with a locked version. `ovsx` is EPL-2.0; it runs in the release only and is not part of anything that is shipped.

## Consequences

- A version in a store cannot be replaced: a bad one is followed by a new release.
- The token of Open VSX runs out, and then its job fails until a person sets a new one.
- Renaming `release.yml` or the repository breaks the policy of the Marketplace.
- The guides name the stores only after the first version is there.

## Alternatives

- **Publishing before the GitHub release.** A version in a store would then exist without its release when a later step fails.
- **A personal access token for the Marketplace (`VSCE_PAT`)**, as Ariadne had it. Publishing needs one for all organizations of Azure DevOps, and Microsoft ends these on 2027-01-27.
- **Trusted publishing for Open VSX too**, which `ovsx` offers. It would spare the last secret and can replace `OVSX_PAT` later.
