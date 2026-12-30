# Developing the VS Code extension

A custom text editor for `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and `*.dfd.yaml`. The file stays a text document of VS Code, which owns undo, redo, saving and
the unsaved state.

The Markdown preview of VS Code draws a ```` ```uml ````, ```` ```er ````, ```` ```c4 ````, ```` ```mindmap ````, ```` ```flow ```` or ```` ```dfd ```` fence and an image link to a `*.uml.yaml`,
`*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` or `*.dfd.yaml` file
(`![orders](../models/orders.uml.yaml)`; a link that starts with `/` is seen from the workspace folder). It reads only
files inside the workspace and draws a changed file once it is saved.

| Part | Where |
| :-- | :-- |
| Extension host | `src/*.ts`, bundled and minified by `build.mjs` into `dist/extension.js` and, for VS Code for the Web, `dist/extension.browser.js`. Only the desktop entry, `src/extension.ts`, uses Node: it hands `src/activate.ts` the reader of linked files and the parser. The browser entry, `src/extension.browser.ts`, finds no linked file and reads the parser through `vscode.workspace.fs`; `tsconfig.browser.json` checks its types without those of Node, and its build fails at a module of Node |
| Webview | `src/webview/`: the editor of `packages/editor` with `VsCodeHost`, built by `ng build` into `dist/webview` |
| Markdown preview | [`packages/markdown`](../../packages/markdown/src/markdown-it.ts), a plugin of markdown-it, which `src/markdown-uml.ts` sets up for VS Code through its entry `preview`, which needs no Node; `media/markdown.css` picks the light or dark picture |
| Messages between them | [`packages/editor-protocol`](../../packages/editor-protocol/src/index.ts) |

## Problems, schema and commands

| What | Where |
| :-- | :-- |
| Problems panel: the findings of the open files, YAML and JSON form, as `cartouche lint` has them | `src/yaml-diagnostics.ts`, `src/yaml-problems.ts`, `src/linked-files.ts` |
| Schemas for `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and `*.dfd.yaml` (`yamlValidation`) and `*.uml.json`, `*.er.json`, `*.c4.json`, `*.mindmap.json`, `*.flow.json` and `*.dfd.json` (`jsonValidation`), copied from `docs/specs/` by `build.mjs` without their `$id`, so that the `$ref`s stay between these files | `dist/schema/` |
| New Diagram… | `src/new-diagram.ts` |
| Class Diagram from Code… | `src/code-diagram.ts`, `src/code-diagram-command.ts`, `src/code-parser.ts` |
| Show as Text or Diagram, open one beside the other, `cartouche.defaultView` | `src/views.ts` |
| Export Diagram…: SVG, PNG and what the kind offers; a file is written whole or not at all | `src/export-*.ts`, `src/png.ts`, `src/write-file.ts` |

The custom editor stays the default editor of all of them. With `cartouche.defaultView` set to `text` it gives way to
the text when VS Code opens a file anew. A switch from the text, by a command of the extension or by "Reopen Editor
With", keeps the diagram. VS Code does not say why it opens an editor, so "Open With" on a file that is not open yet,
and a diagram tab restored after a restart, show the text first.

## The .vsix

`pnpm --filter cartouche-vscode package <version>` builds the extension and packs it as
`vsix/cartouche-vscode-<version>.vsix`; it is never a pre-release, also not as 0.x. Without a version it takes the one of
`package.json`, which is not changed. [`scripts/package.mjs`](scripts/package.mjs) writes the icon, one `LICENSE` with
both license texts and the changelog (git-cliff, from the commits that touch the extension and its packages; it is
complete only in a full clone) just before packing. [`.vscodeignore`](.vscodeignore) says what stays out.

The extension ships without `node_modules`: what it needs is bundled into `dist/`. A new file that it reads at run time
belongs there.

The file may have at most 4,300,000 bytes: the script removes a larger one and fails, also in the release workflow. The
number and its reason stand in [`scripts/package.mjs`](scripts/package.mjs).

`test/installed.e2e.ts`, one of the tests in VS Code, packs the built extension, installs the file into a clean VS Code
and opens a sample with it: in the pinned VS Code and in the oldest one that `engines.vscode` names, which it reads from
`package.json`. In the pinned one it also edits a diagram in a folder that is not trusted, which only an installed
extension shows: VS Code never switches off one under development. It also checks that the file has both bundles, that its manifest names the extension kind `web`, and that packing over the budget fails. The [release workflow](../../docs/releasing.md)
attaches the file to the release; no marketplace has it yet.

## Commands

| What | How |
| :-- | :-- |
| Build | `pnpm --filter cartouche-vscode build` |
| Try it | build, then `code --extensionDevelopmentPath="$PWD/apps/vscode" samples` |
| Unit tests | `pnpm --filter cartouche-vscode test`: the extension host with Vitest, the webview with `ng test`, among them the contract tests of `Host` |
| Tests in VS Code | build, then `pnpm --filter cartouche-vscode e2e`; `-g <name>` runs one |
| Pictures of the [guide page](../../docs/guide/vscode.md) | `pnpm --filter cartouche-vscode capture` builds and takes them anew with [a script](capture/); Linux with `xvfb-run`, elsewhere as the tests in VS Code |

## Tests in a real VS Code

[`test/`](test/) starts VS Code with the built extension and drives its window with Playwright: it opens a file of
every kind, changes, saves and undoes one, changes the text beside it (for every kind with
`CARTOUCHE_WHOLE_SET=1`, which `scripts/verify.sh --whole` sets before a release), moves and closes the tab, and shows a page with
diagrams in the Markdown preview. They fail on anything a webview's content security policy refuses. The first run downloads the pinned VS Code into `.vscode-test/`; set
`CARTOUCHE_VSCODE_PATH` to the binary of another one. The oldest VS Code, which only the test of the packed file uses,
is downloaded there too, also when the variable is set.

`test/web.e2e.ts` starts VS Code for the Web of the same version (`@vscode/test-web`, downloaded into
`.vscode-test/web/`) with the built extension and a virtual workspace, and drives it in the Chromium of Playwright,
which has to be installed once: `pnpm --filter cartouche-vscode exec playwright install chromium`. It opens, saves,
makes and exports diagrams, lists a finding in the Problems panel and shows a page in the Markdown preview. It opens no window, so it also runs on a Mac:
`pnpm --filter cartouche-vscode exec playwright test -c test web.e2e.ts`, after a build.

The gate runs all of these in its part `vscode`, on Linux under `xvfb-run` (package `xvfb`), so that no window opens.

**On a Mac** (and on Windows) the gate skips them and says so, because they would open windows. To run them there,
allow the windows and leave the mouse and keyboard alone while they run:

```sh
CARTOUCHE_VSCODE_WINDOWS=1 pnpm --filter cartouche-vscode e2e
```

They have only run on Linux so far.
