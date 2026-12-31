# AGENTS.md

Rules for humans and coding agents working on Cartouche, a diagram editor for diagrams kept as YAML files. Generated text (docs, issues, commits, code) is written in US English.

## Checks

The gate is `scripts/verify.sh --changed --local`; the head of the script describes the other forms.

## Repo rules

- Before a commit, run the tests of what you changed and format, lint and type check of the changed packages. Leave the gate to the checks of the pull request.
- A file that a package reads from outside its folder gets a rule with a reason in `scripts/changed-paths.json`.
- Pull requests go into `release/next`, never into `main`.

## Read before

- Before changing UI, read `docs/STYLEGUIDE.md` and the base guide it names.
- Before changing `apps/vscode` or running its tests, read `apps/vscode/DEVELOPING.md`.
