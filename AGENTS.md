# AGENTS.md

Rules for humans and coding agents working on Cartouche, a diagram editor for diagrams kept as YAML files. Generated text (docs, issues, commits, code) is written in US English.

## Checks

The gate is `scripts/verify.sh --changed --local`; the head of the script describes the other forms.

## Repo rules

- Before a commit, run the tests of what you changed and format, lint and type check of the changed packages. Leave the gate to the checks of the pull request.
- A file that a package reads from outside its folder gets a rule with a reason in `scripts/changed-paths.json`.
- Pull requests go into `release/next`, never into `main`.

## Read before

- Before adding a package, app, directory or dependency, read `docs/agents-md-refs/workspace.md`.
- Before adding a kind of diagram or changing a format or the command `cartouche`, read `docs/agents-md-refs/kinds.md`.
- Before changing UI or using the icon, read `docs/agents-md-refs/ui.md`.
- Before writing an ADR, read `docs/agents-md-refs/adr.md`.
- Before running or changing the browser tests of the web app, read `docs/agents-md-refs/browser-tests.md`.
- Before changing `apps/vscode` or running its tests, read `apps/vscode/DEVELOPING.md`.
