# AGENTS.md

Guidance for humans and coding agents working in this repository. Generated text (docs, issues, commits, code) is written in US English.

Cartouche is a UML diagram editor. There is no code yet; class diagrams come first.

## Rules

- Work goes into `release/next`, never straight into `main`. Cut a branch `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`. `main` only receives the release pull request, as a merge commit.
- Decisions are recorded in `docs/adr/`.
- The icon is `assets/icon/icon.svg`; at 16 px use `assets/icon/icon-16.svg`.
- The editor shell knows no concrete kind of diagram and no concrete host: a kind registers through `DiagramKind`, files and menus go through `Host` ([ADR 0003](docs/adr/0003-diagram-kind-and-host.md)).

## Issue and PR conventions

- Hierarchy: Epic → Feature → PBI, linked as native sub-issues; dependencies as "blocked by". Titles carry the level prefix (`[PBI] feat(scope): …`).
- One branch and one PR per PBI; the PR title is a Conventional Commit and the body says `Closes #<PBI>`.
