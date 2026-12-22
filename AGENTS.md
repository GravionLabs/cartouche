# AGENTS.md

Guidance for humans and coding agents working in this repository. Generated text (docs, issues, commits, code) is written in US English.

Cartouche is a UML diagram editor for the web, VS Code and the desktop. There is no code yet; class diagrams come first, then sequence diagrams.

## Layout

The stack, the packages and the allowed imports are decided in [ADR 0001](docs/adr/0001-stack-workspace-and-packages.md). A directory appears with the issue that needs it.

| Path | What |
| :-- | :-- |
| `packages/format/` | YAML, errors, findings, layout helpers, registry of kinds; no framework |
| `packages/uml/` | class and sequence diagrams: model, format, validation, layout, drawing; no framework |
| `packages/editor/` | the editor: canvas, tabs, inspector, source panel (Angular) |
| `packages/editor-protocol/` | messages between the VS Code extension and its webview |
| `packages/cartouche/` | the published package `@gravionlabs/cartouche` and the command `cartouche` |
| `apps/web/`, `apps/vscode/`, `apps/desktop/`, `apps/site/` | the web app, the extension, the desktop app, the public site |
| `docs/adr/` | decisions |

## Rules

- Work goes into `release/next`, never straight into `main`. Cut a branch `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`. `main` only receives the release pull request, as a merge commit.
- Decisions are recorded in `docs/adr/`.
- The icon is `assets/icon/icon.svg`; at 16 px use `assets/icon/icon-16.svg`.
- The editor shell knows no concrete kind of diagram and no concrete host: a kind registers through `DiagramKind`, files and menus go through `Host` ([ADR 0003](docs/adr/0003-diagram-kind-and-host.md)).

## Issue and PR conventions

- Hierarchy: Epic → Feature → PBI, linked as native sub-issues; dependencies as "blocked by". Titles carry the level prefix (`[PBI] feat(scope): …`).
- One branch and one PR per PBI; the PR title is a Conventional Commit and the body says `Closes #<PBI>`.
