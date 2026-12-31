# ADR 0001: Stack, workspace and packages

- Status: Accepted
- Date: 2026-12-22
- Issues: #10, #2, #1
- Amended by: [ADR 0005](0005-embeddable-viewer-and-json.md) (Accepted): the viewer in the published package; [ADR 0006](0006-entity-relationship-diagrams.md) (Accepted): the packages `drawing` and `er`; [ADR 0017](0017-c4-diagrams.md) (Accepted): the package `c4`; [ADR 0018](0018-mind-maps.md) (Accepted): the package `mindmap`; [ADR 0019](0019-copies-from-ariadne-stay.md) (Accepted): "Code from Ariadne", the copies stay and a fix is carried over by hand; [ADR 0827](0827-flowcharts.md) (Accepted): the package `flowchart`; [ADR 0893](0893-markdown-plugins.md) (Accepted): the package `markdown` and the published entries for Markdown; [ADR 0928](0928-data-flow-diagrams.md) (Accepted): the package `dfd`; [ADR 0993](0993-class-diagrams-from-code.md) (Accepted): the package `code`

## Context

Cartouche edits UML diagrams in three shells: a web app, a VS Code extension and a desktop app. A command line checks and exports the same files. All four need the same model, format, validation and drawing, and two of them (the command line and the extension host of VS Code) run without a browser.

The project starts from [Ariadne](https://github.com/GravionLabs/ariadne), an editor for MassTransit sagas that solved much of this already: a framework-free core, an Angular editor on f-flow and a VS Code extension. Its core, however, is written for sagas throughout. Cartouche separates what every kind of diagram needs from what one kind needs, so that sagas can join later ([Epic #1](https://github.com/GravionLabs/cartouche/issues/1)).

## Decision

### Stack

| Part | Choice | Reason |
| :-- | :-- | :-- |
| Language | TypeScript; Rust only in the desktop app | one language for editor, extension and command line |
| UI | Angular 22 | f-flow and Helix are Angular libraries; the other GravionLabs apps use it |
| Canvas | Foblex f-flow (`@foblex/flow`) | nodes, groups, connections, minimap and drag are there; proven in Ariadne |
| State | NgRx signal store (`@ngrx/signals`) | one store per document with its own undo history, as in Ariadne |
| Components and tokens | `@gravionlabs/helix-ui` | the common look; it also brings the design tokens (`tokens.css`) |
| Application frame | `@gravionlabs/helix-app` | toolbar, activity bar, panels, status bar and settings of a desktop-like app; used by Nixe, Poimen and MCP Studio |
| Desktop bindings | `@gravionlabs/helix-tauri` | platform, app version and updater |
| Source panel | CodeMirror | small enough to load on demand; proven in Ariadne |
| Layout | dagre (`@dagrejs/dagre`); since [ADR 0007](0007-own-layered-layout.md) a rewrite of it | runs without a browser |
| YAML | `yaml` | keeps positions in the text, which errors and the source panel need |
| Packages | pnpm workspace | strict dependencies between packages |
| Tests | Vitest | the same runner for all packages |
| Lint and format | oxlint, oxfmt; ESLint only for Angular templates | fast; the same split as in Ariadne |

There is no `@gravionlabs/helix-tokens` package: the tokens are part of `helix-ui`. `@gravionlabs/helix-shell` is not used: it is a frame for websites with routes, sign-in pages and landing sections, and it requires PrimeIcons.

### Workspace

```
packages/
  format/            @gravionlabs/cartouche-format: YAML, errors, findings, layout helpers, the registry of kinds
  uml/               @gravionlabs/cartouche-uml: class and sequence diagrams: model, format, validation, layout, drawing
  editor/            @gravionlabs/cartouche-editor: canvas, tabs, inspector, source panel (Angular)
  editor-protocol/   the messages between the VS Code extension and its webview; comes with the extension
  cartouche/         @gravionlabs/cartouche: the published package and the command `cartouche`
apps/
  web/               the web app
  vscode/            the VS Code extension
  desktop/           the desktop app: the Rust part and its configuration
  site/              the public site
```

A directory appears with the issue that needs it.

Allowed imports; everything else is forbidden and checked by lint:

| From | May import |
| :-- | :-- |
| `format` | nothing of the workspace |
| `uml` | `format` |
| `editor` | `format`; `uml` only below `src/kinds/` |
| `editor-protocol` | nothing of the workspace |
| `cartouche` | `format`, `uml` |
| `apps/web` | `format`, `uml`, `editor` |
| `apps/vscode` | extension host: `format`, `uml`, `editor-protocol`; webview: `editor`, `editor-protocol` as well |
| `apps/desktop` | nothing; it loads the build of `apps/web` |
| `apps/site` | `format`, `uml` for pictures; the build of `apps/web` as the demo |

- `format`, `uml` and `cartouche` use no Angular and no DOM. Only the command in `packages/cartouche` uses Node APIs.
- Packages never import from `apps/`.
- The registration of the kinds is done once per program, in the app or the command.

### What is published

Only `@gravionlabs/cartouche` goes to npm. It contains the code and the types of `format` and `uml` and offers:

- the functions to open, check, lay out, write and draw a document, without a framework;
- the command `cartouche` with `lint` and `export`.

The other packages are `private`. Publishing one of them later is possible; withdrawing a published one is not. The packages share one version for the whole repository, taken from GitVersion.

### Code from Ariadne

Reused from Ariadne: the parts of its core that are not about sagas (YAML limits, errors, source positions, dagre wrapper), the document registry with tabs, drafts and recovery, the file access of the browser, the undo feature, the source panel, and the structure of the VS Code extension.

- The code is copied and adapted, not shared: Ariadne publishes only its viewer, and a shared package would tie both release cycles together now.
- A file that is mostly copied starts with a comment that names its path in Ariadne and the commit. Ariadne is MIT-licensed and has the same owner, so the license of Cartouche applies to the copy.
- A copy kept unchanged for tests lies in its own directory with a `SOURCE.txt` that names repository, commit and license.

## Consequences

- The command line and the VS Code extension host do not install Angular.
- A fix in copied code has to be made in both repositories until Ariadne uses Cartouche's packages.
- Users get one package to install, at the price that they cannot take only `format`.
- Everything visual depends on Helix; a missing part is added there, not here.

## Alternatives

- **Continue in Ariadne** (its Epic #426). Rejected by the owner: a UML editor deserves its own project, and the core there is built around sagas.
- **Publish every package.** More flexible for users, but every internal change would become a public one.
- **Extract a shared package from Ariadne first.** Cleaner in the long run, but it delays the first diagram and would fix an interface before a second user of it exists.
- **`helix-shell` as the frame.** See above; it fits a website, not an editor.

## Amendment: the viewer (ADR 0005, after 1.0)

- **Workspace.** A private `packages/viewer/` (`@gravionlabs/cartouche-viewer`): the custom element, and the Angular wrapper below `src/angular/`.
- **Imports.** `viewer` may import `format` and `uml`; only `src/angular/` may import Angular. `cartouche` may import `viewer` as well.
- **Published.** Still only `@gravionlabs/cartouche`. Beside the functions and the command it offers the entries `/viewer` (the element) and `/viewer/angular` (the wrapper), with Angular as an optional peer dependency.
- **No Angular and no DOM** holds for `format`, `uml`, the functions and the command of `cartouche`. The viewer uses the DOM, and its wrapper Angular.
- The viewer is a program of its own and registers the kinds in its `kinds.ts`.
- `apps/site` may import the published entry `@gravionlabs/cartouche/viewer`, and no other of that package: its demo page shows the viewer as a reader gets it.
