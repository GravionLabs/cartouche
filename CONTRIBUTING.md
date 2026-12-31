# Contributing to Cartouche

[README.md](README.md) says what Cartouche is. [AGENTS.md](AGENTS.md) holds the rules that every task needs, for people and coding agents alike, and names the files in [docs/agents-md-refs/](docs/agents-md-refs/) that hold the others; this page is the way in. Report a vulnerability privately, as the [security policy](SECURITY.md) says, never in a public issue.

Docs, issues, commits and code are written in US English.

## Setup

You need [Git](https://git-scm.com/), Node.js 26 and [pnpm](https://pnpm.io/installation); pnpm switches to the version in `package.json` by itself.

```sh
git clone https://github.com/GravionLabs/cartouche.git
cd cartouche
pnpm install
pnpm start      # the web app at http://localhost:4200
```

The command and the other packages are built with `pnpm build`; the built command then runs without installing:

```sh
pnpm build
node packages/cartouche/dist/cli.js lint docs/examples/*.uml.yaml
```

The Rust code of the [desktop app](docs/desktop.md) needs [rustup](https://rustup.rs): it installs the version pinned in [`rust-toolchain.toml`](rust-toolchain.toml), with rustfmt and clippy. Without Rust the gate skips its Rust checks on a developer machine.

The commands that check a change, also for a single package, are listed in [AGENTS.md](AGENTS.md#checks). Others:

| Command | Does |
| :-- | :-- |
| `pnpm --filter @gravionlabs/cartouche-desktop start`, `build` | runs the [desktop app](docs/desktop.md), builds it without an installer; needs Rust and the system libraries, so `pnpm build` leaves it out |
| `pnpm run pages` | builds the public site and the web app into `dist/pages`, under `/cartouche/` |
| `pnpm --filter @gravionlabs/cartouche-web capture` | takes the [pictures of the guide](docs/images/guide/) anew with [a script](apps/web/capture/); needs the Chromium of the browser tests, and `ffmpeg` for the GIF, which is skipped without it |
| `scripts/test-image.sh` | builds and starts the container image of the web app and checks it; skipped without Docker, not part of the gate |

`/dev/cards?count=500` of the web app draws cards to measure the canvas.

### In a dev container

[`.devcontainer/`](.devcontainer/) describes a container with all that `scripts/verify.sh` needs: Node.js, pnpm, the browsers of the tests and a VS Code without a screen. The dependencies are installed when the container is created, which takes a few minutes the first time.

- **VS Code:** with Docker running and the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension installed, open the folder of your clone and run **Dev Containers: Reopen in Container**.
- **GitHub Codespaces:** on the page of the repository, choose **Code → Codespaces**, then **Create codespace** on your branch.

The tools for the desktop app are not in the container: the gate says that it skips its Rust checks.

## The workspace

| Path | What |
| :-- | :-- |
| `packages/format/` | YAML, errors, findings, layout helpers, registry of kinds; no framework |
| `packages/drawing/` | what every drawn diagram needs, such as SVG frame, themes and routing of lines; no framework |
| `packages/uml/` | class, sequence, state, activity, component, use case and deployment diagrams; no framework |
| `packages/er/` | entity-relationship diagrams; no framework |
| `packages/c4/` | C4 context and container diagrams; no framework |
| `packages/mindmap/` | mind maps; no framework |
| `packages/flowchart/` | flowcharts; no framework |
| `packages/dfd/` | data flow diagrams with trust boundaries; no framework |
| `packages/code/` | class diagrams from source code: a reader for each language and the step to the diagram; no framework |
| `packages/markdown/` | the diagrams of a Markdown page, as plugins of markdown-it and remark; knows no concrete kind; no framework |
| `packages/editor/` | the editor (Angular) |
| `packages/editor-protocol/` | messages between the VS Code extension and its webview |
| `packages/viewer/` | the read-only element `<cartouche-diagram>`, with an Angular wrapper |
| `packages/cartouche/` | the published package `@gravionlabs/cartouche` and the command `cartouche` |
| `apps/web/` | the web app |
| `apps/vscode/` | the [VS Code extension](apps/vscode/DEVELOPING.md) |
| `apps/desktop/` | the [desktop app](docs/desktop.md) (Tauri) |
| `apps/site/` | the public site, built from `docs/` |
| `lint/`, `lint-probe/` | own lint rules and the proof that they hold |
| `docs/adr/` | decisions |
| `samples/` | diagrams to start from, listed by the new dialog and the site |
| `skills/cartouche/`, `.claude-plugin/` | the skill for coding agents and the Claude Code plugin |
| `testdata/` | fixtures of the tests; `saga-kind/` is a copy of Ariadne's saga core, see its `SOURCE.txt` |

[ADR 0001](docs/adr/0001-stack-workspace-and-packages.md) decides the stack, the packages and who may import whom; lint checks the imports.

## The gate

Every change of code comes with tests. Before a commit, run the tests of what you changed; the checks of the pull request run the gate. To run it on your machine:

```sh
scripts/verify.sh --changed --local
```

It runs what your change reaches and leaves the rest to CI (the head of [the script](scripts/verify.sh) describes the forms). Without arguments, `scripts/verify.sh` runs everything: it installs, checks the format and the size of `AGENTS.md`, parses the SVG files (with `python3`), lints, type-checks, builds, tests, drives the built web app in Chromium (its main path also in Firefox and WebKit) the packed package in Chromium and the extension in VS Code, and checks the performance budgets. CI runs the same script, for a pull request into `release/next` with `--changed`, in five parts that run beside each other; the check `ci` is green only when all of them are. It says how long each step took and lists the times at the end, on GitHub also on the page of the run. A job of a part stops after 20 minutes. CI keeps the browsers and the VS Code it downloads in caches named by their versions. The browser tests need the Chromium, Firefox and WebKit of Playwright, once per machine and again after an update of Playwright: `pnpm --filter @gravionlabs/cartouche-web exec playwright install chromium firefox webkit`; on Linux, `--with-deps` after `install` also installs the system libraries they need. On a machine where Firefox or WebKit cannot be started, the tests run without it and say so; in CI they fail. `pnpm format` fixes the format of all files except Markdown.

To run one part on a machine, for example the one that failed in CI:

```sh
scripts/verify.sh --part static    # format, lint, ADR numbers, AGENTS.md size, SVG files, own scripts, type check, Rust
scripts/verify.sh --part unit      # build and tests
scripts/verify.sh --part browser   # build and browser tests of the web app and the packed package
scripts/verify.sh --part vscode    # build and tests in a real VS Code
scripts/verify.sh --part budgets   # build and performance budgets
```

Each also takes `--changed` after it, as in `scripts/verify.sh --part unit --changed`.

Two things run in full only before a release, in the gate that the [release workflow](docs/releasing.md) calls on `main`, and the release is published only when it is green: the whole flow in VS Code (open, change, save, undo, follow the text) for every kind of diagram, and axe on every view of the editor in every theme. Every other run, also that of the release pull request, takes the flow for one kind, opens a file of every other one, and runs axe on every view in the light theme and in the other two only on the views that differ by theme. To run the whole set by hand, put `--whole` first, as in `scripts/verify.sh --whole` or `scripts/verify.sh --whole --part vscode`.

## Issues, branches and pull requests

- Work is planned in GitHub issues as Epic → Feature → PBI, linked as native sub-issues, with dependencies as "blocked by". Titles carry the level, e.g. `[PBI] feat(scope): …`.
- One branch and one pull request per PBI. Cut `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`.
- Commits and the pull request title follow [Conventional Commits](https://www.conventionalcommits.org/); they decide the next version.
- The body of the pull request says `Closes #<PBI>`.
- `main` only receives the release pull request, made from a commit of `release/next`, as a merge commit. That merge publishes a [release](docs/releasing.md).
- A release puts the VS Code extension on the Visual Studio Marketplace when the variable `PUBLISH_MARKETPLACE` is `true`, and on Open VSX when the secret `OVSX_PAT` is set; [the first steps by hand](docs/releasing.md#publish-the-extension-to-the-stores).

## Dependencies

The check `Dependency review` of a pull request fails when it brings in a dependency with a known gap of severity `high` or worse, or with a license outside the list in [its workflow](.github/workflows/dependency-review.yml) ([ADR 0122](docs/adr/0122-code-scanning-and-dependency-review.md)). The log of the job names the package and the reason.

- **A gap:** take a version without it. When that version is younger than the 7 days of `minimumReleaseAge`, name it under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, with the date after which the line can go. When there is none, take another package or wait; a person decides about anything else.
- **A license:** take another package when you can. When not, check what the license asks for (the license GitHub shows can be wrong or unreadable). A license that asks for a notice at most goes into `allow-licenses`; otherwise the package is an exception in `allow-dependencies-licenses`, with a comment that names it, its license and whether Cartouche ships it. Say so in the description of the pull request.

## Decisions

Decisions are recorded in [docs/adr](docs/adr/). The number of a new ADR is the number of the issue that brings it, with at least four digits, such as `0444-folder-explorer.md` for #444, so that two issues in work never need the same one. The numbers have gaps, and an existing ADR keeps its number; `scripts/verify.sh` fails when two share one. A new ADR has the status `Proposed` until the owner of the repository accepts it. The owner does so as soon as they decide that it holds; an ADR that only writes down a decision the owner has already made is `Accepted` from the start. Merging an ADR or the code it decides does not accept it. Read these before you change what they decide:

- [0001: stack, workspace and packages](docs/adr/0001-stack-workspace-and-packages.md)
- [0002: the document format of UML diagrams](docs/adr/0002-uml-document-format.md)
- [0003: the contracts `DiagramKind` and `Host`](docs/adr/0003-diagram-kind-and-host.md)
- [0004: the desktop shell is Tauri](docs/adr/0004-desktop-shell.md)
- [0005: an embeddable viewer, and JSON as a second form for exchange](docs/adr/0005-embeddable-viewer-and-json.md)
- [0006: entity-relationship diagrams](docs/adr/0006-entity-relationship-diagrams.md)
- [0007: the layered layout is our own, rewritten from dagre](docs/adr/0007-own-layered-layout.md)
- [0008: additions to version 1 of the UML formats](docs/adr/0008-additions-to-version-1.md)
- [0009: state diagrams](docs/adr/0009-state-diagrams.md)
- [0010: activity diagrams](docs/adr/0010-activity-diagrams.md)
- [0011: component diagrams](docs/adr/0011-component-diagrams.md)
- [0012: use case diagrams](docs/adr/0012-use-case-diagrams.md)
- [0013: versions and releases](docs/adr/0013-versions-and-releases.md)
- [0014: how version 1 of the formats changes until Cartouche 1.0](docs/adr/0014-changes-of-version-1-until-1-0.md)
- [0015: deployment diagrams](docs/adr/0015-deployment-diagrams.md)
- [0016: the application frame](docs/adr/0016-application-frame.md)
- [0017: C4 context and container diagrams](docs/adr/0017-c4-diagrams.md)
- [0018: mind maps](docs/adr/0018-mind-maps.md)
- [0019: the copies from Ariadne stay](docs/adr/0019-copies-from-ariadne-stay.md): a fix that matters for both projects is carried over by hand, as an issue in the other repository
- [0020: the folder explorer](docs/adr/0020-folder-explorer.md)
- [0021: lanes of activity diagrams](docs/adr/0021-lanes-of-activity-diagrams.md)
- [0122: code scanning and dependency review](docs/adr/0122-code-scanning-and-dependency-review.md)
- [0129: the extension in the stores of VS Code](docs/adr/0129-extension-stores.md)
- [0569: the schema line at the top of a file is kept](docs/adr/0569-keep-the-schema-line.md)
- [0809: a note over several participants](docs/adr/0809-notes-over-several-participants.md)
- [0810: groups of participants in sequence diagrams](docs/adr/0810-groups-of-participants.md)
- [0812: packages in packages in class diagrams](docs/adr/0812-packages-in-packages.md)
- [0827: flowcharts](docs/adr/0827-flowcharts.md)
- [0893: Markdown plugins](docs/adr/0893-markdown-plugins.md)
- [0928: data flow diagrams](docs/adr/0928-data-flow-diagrams.md)
- [0975: notes and frames in every kind of diagram](docs/adr/0975-notes-and-frames.md)
- [0993: class diagrams from source code](docs/adr/0993-class-diagrams-from-code.md)
- [1011: bends of lines](docs/adr/1011-bends-of-lines.md)
- [1017: opening the diagram a reference names](docs/adr/1017-open-a-referenced-diagram.md)
- [1134: how the formats change from Cartouche 1.0 on](docs/adr/1134-formats-from-1-0-on.md)
