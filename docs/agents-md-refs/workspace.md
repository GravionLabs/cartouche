# Packages, apps, directories and dependencies

The stack, the packages and who may import whom are decided in [ADR 0001](../adr/0001-stack-workspace-and-packages.md). A directory appears with the issue that needs it.

A new package or app:

- has the scripts `typecheck`, `test` and, when it is built, `build`; the gate and CI then include it without a change;
- lists every package it imports in its own `package.json`, those of the workspace as `workspace:*`;
- gets, for each new directory, an override of the import directions in `.oxlintrc.json` and a probe file in `lint-probe/`.

An Angular app that imports components of a workspace package maps that package to its source in `paths` of its `tsconfig.json`; without it the test build does not compile their templates.

A row of the table of packages in [CONTRIBUTING.md](../../CONTRIBUTING.md#the-workspace) says what the package is for, not what is built of it; it changes when the package is added or its purpose changes.

An exception to `minimumReleaseAge` names exact versions and its end in `minimumReleaseAgeExclude` of `pnpm-workspace.yaml`. Helix (`@gravionlabs/helix-*`), our own design system, is exempt in every version.
