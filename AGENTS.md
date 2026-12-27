# AGENTS.md

Guidance for humans and coding agents working in this repository. Generated text (docs, issues, commits, code) is written in US English.

Cartouche is a diagram editor for UML class, sequence, state, activity, component, use case and deployment diagrams, entity-relationship diagrams, C4 context and container diagrams and mind maps kept as YAML files. There are the web app, the desktop app, the command `cartouche`, the viewer and the skill for coding agents. There is also a VS Code extension. A push to `main` publishes the site (`.github/workflows/pages.yml`) and a release with the installers, the extension, the command and the container image (`.github/workflows/release.yml`, [how](docs/releasing.md)).

## Layout

The stack, the packages and the allowed imports are decided in [ADR 0001](docs/adr/0001-stack-workspace-and-packages.md). A directory appears with the issue that needs it.

| Path | What |
| :-- | :-- |
| `packages/format/` | YAML, errors, findings, layout helpers, registry of kinds; no framework |
| `packages/drawing/` | what every drawn diagram needs: the frame of an SVG, themes, text sizes, text alternatives, escaping, what Mermaid and PlantUML text share, the shared reader of Mermaid text, routing of lines and their labels, elements that lie in others, the helpers of the comparison of two states; imports `format` only; no framework |
| `packages/uml/` | class, sequence, state, activity, component, use case and deployment diagrams; no framework |
| `packages/er/` | entity-relationship diagrams; no framework |
| `packages/c4/` | C4 context and container diagrams; no framework |
| `packages/mindmap/` | mind maps; no framework |
| `packages/editor/` | the editor: canvas, tabs, inspector, source panel (Angular) |
| `packages/editor-protocol/` | messages between the VS Code extension and its webview |
| `packages/viewer/` | the read-only custom element `<cartouche-diagram>`; no framework, only its Angular wrapper in `src/angular/` |
| `packages/cartouche/` | the published package `@gravionlabs/cartouche` and the command `cartouche` |
| `apps/web/`, `apps/vscode/`, `apps/desktop/`, `apps/site/` | the web app, the [extension](apps/vscode/DEVELOPING.md), the desktop app ([Tauri](docs/desktop.md)), the public site |
| `samples/` | diagrams to start from, listed by the new dialog and the site; a new one is also added to the `samples.ts` of its kind in `packages/editor/src/kinds/`, and its picture is drawn with `pnpm --filter @gravionlabs/cartouche-editor pictures` |
| `skills/cartouche/`, `.claude-plugin/` | the skill for coding agents and the Claude Code plugin; a change of a format or of the command changes the skill |
| `lint/` | own lint rules; `lint-probe/` proves that they hold |
| `docs/adr/` | decisions |
| `testdata/saga-kind/` | copy of Ariadne's saga core, the test of `DiagramKind` with a third kind; see its `SOURCE.txt` |

## Commands

Node.js 26 and pnpm; pnpm switches to the version in `package.json` by itself.

| Command | Does |
| :-- | :-- |
| `scripts/verify.sh` | the gate with everything: install, format, its own scripts, ADR numbers, lint, tests of the selection, typecheck, build, test, browser tests, Rust, performance budgets; fails when a test leaves something in the temp directory it gives them; says how long each step took. CI runs it on a push to `release/**`, for a pull request into `main`, by hand and before a release |
| `scripts/verify.sh --part <part>` | one part of the gate: `static` (format, lint, ADR numbers, SVG files, the tests of its own scripts, type check, Rust), `unit` (build, tests), `browser` (browser tests) or `budgets`; every part installs, and `browser` and `budgets` build when they have something to run. Goes before `--changed`, e.g. `scripts/verify.sh --part unit --changed`. CI runs each part in a job of its own, and the check `ci` is green when all are |
| `scripts/verify.sh --changed [<base>]` | what the difference to the base (default `origin/release/next`) reaches: typecheck, build, tests, browser tests and budgets of the changed packages and of those that depend on them; format, lint, ADR numbers and SVG files always for the whole repository. CI runs it for a pull request into `release/next`, with the selection and rules of the base commit |
| `scripts/verify.sh --changed --local [<base>]` | the short form for a run on a machine (`.agents/config.json`): as `--changed`, but tests and budgets of the changed packages only, and browser tests only when they changed; CI runs the rest |
| `pnpm install` | installs the workspace |
| `pnpm start` | serves the web app at `http://localhost:4200`; `/dev/cards?count=500` draws cards to measure the canvas |
| `pnpm --filter @gravionlabs/cartouche-desktop start`, `build` | runs the [desktop app](docs/desktop.md), builds it without an installer; needs Rust and the system libraries, so `pnpm build` leaves it out |
| `pnpm run pages` | builds the public site and the web app into `dist/pages`, under `/cartouche/` |
| `scripts/test-image.sh` | builds and starts the container image of the web app and checks it; skipped without Docker, not part of the gate |
| `pnpm format` | formats all files except Markdown; `pnpm format:check` only checks |
| `pnpm lint` | oxlint, then the lint probe |
| `pnpm typecheck`, `pnpm build`, `pnpm test` | run in every package that has the script |
| `pnpm --filter @gravionlabs/cartouche-web e2e` | the [browser tests](apps/web/e2e/) against the built app (`pnpm build` first), in Chromium, the main path also in Firefox and WebKit; once before: `pnpm --filter @gravionlabs/cartouche-web exec playwright install chromium firefox webkit` (on Linux, `--with-deps` also installs their system libraries). Without Firefox or WebKit it says so and runs without them; in CI it fails |
| `pnpm --filter cartouche-vscode e2e` | the tests of the extension in a real VS Code (`pnpm build` first); Linux with `xvfb-run`, elsewhere [see here](apps/vscode/DEVELOPING.md) |
| `pnpm --filter @gravionlabs/cartouche-web capture` | takes the [pictures of the guide](docs/images/guide/) anew with [a script](apps/web/capture/); needs the Chromium of the browser tests, and `ffmpeg` for the GIF, which is skipped without it |
| `pnpm perf` | the benchmarks (`*.perf.ts`) against [their budgets](docs/specs/performance-budgets.md); `pnpm test` does not run them |
| `pnpm --filter @gravionlabs/cartouche-format test` | the tests of one package |

A new package or app:

- has the scripts `typecheck`, `test` and, when it is built, `build`; the gate and CI then include it without a change;
- with browser tests (`e2e`), names their folder in `browser_tests` of `scripts/changed-paths.json`;
- lists every package it imports in its own `package.json`, those of the workspace as `workspace:*`;
- keeps to the import directions of ADR 0001. They are the `overrides` of `.oxlintrc.json`; `lint-probe/` proves that they hold. A new directory gets an override and a probe file there.

An Angular app that imports components of a workspace package maps that package to its source in `paths` of its `tsconfig.json`; without it the test build does not compile their templates.

A dependency younger than 7 days is not installed (`minimumReleaseAge`; an exception names exact versions and its end in `minimumReleaseAgeExclude`), and an install script has to be allowed in `pnpm-workspace.yaml`.

## Rules

- Every change of code comes with tests. Before a commit, run the tests of what you changed and format, lint and type check of the changed packages. Leave `scripts/verify.sh`, also with `--changed --local`, to the checks of the pull request. Run it here only when the change is about these checks themselves or a person asks for it, once and never two at the same time. When a check of the pull request fails, run that test or step here before you push the fix.
- A file that a package reads from outside its folder gets a rule with a reason in `scripts/changed-paths.json`. A path that no rule and no package covers runs everything.
- Work goes into `release/next`, never straight into `main`. Cut a branch `<type>/<nr>-<slug>` from `release/next` and open the pull request into `release/next`. `main` only receives the release pull request, as a merge commit.
- Decisions are recorded in `docs/adr/`. The number of a new ADR is the number of the issue that brings it, with at least four digits (`0444-folder-explorer.md` for #444), not the next free number as the skill `adr` says. The numbers have gaps; an existing ADR keeps its number.
- `AGENTS.md` never holds the state of work, neither what is built nor what is missing. A row of a package table says what the package is for; it changes when the package is added or its purpose changes.
- The icon is `assets/icon/icon.svg`; at 16 px use `assets/icon/icon-16.svg`.
- The editor shell knows no concrete kind of diagram and no concrete host: a kind registers through `DiagramKind`, files and menus go through `Host` ([ADR 0003](docs/adr/0003-diagram-kind-and-host.md)).
- The id of a concrete kind is written only in `packages/uml/`, `packages/er/`, `packages/c4/`, `packages/mindmap/`, `packages/editor/src/kinds/`, tests and the `kinds.ts` of a program that registers the kinds; the lint rule `cartouche/no-concrete-kind` checks it. A new kind adds its id to the options of the rule in `.oxlintrc.json`.

## UI style guide

Before changing UI, read the base guide `apps/web/node_modules/@gravionlabs/helix-ui/styleguide/STYLEGUIDE.md` (after `pnpm install`), then [docs/STYLEGUIDE.md](docs/STYLEGUIDE.md), which lists this project's rules and deviations; read a deep-dive file of either when its condition applies. Both are binding: a deviation needs a reason in the PR description.

## Issue and PR conventions

- Hierarchy: Epic → Feature → PBI, linked as native sub-issues; dependencies as "blocked by". Titles carry the level prefix (`[PBI] feat(scope): …`).
- One branch and one PR per PBI; the PR title is a Conventional Commit and the body says `Closes #<PBI>`.
