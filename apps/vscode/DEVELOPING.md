# Developing the VS Code extension

A custom text editor for `*.uml.yaml`. The file stays a text document of VS Code, which owns undo, redo, saving and
the unsaved state.

The Markdown preview of VS Code draws a ```` ```uml ```` fence and an image link to a `*.uml.yaml` file
(`![orders](../models/orders.uml.yaml)`; a link that starts with `/` is seen from the workspace folder). It reads only
files inside the workspace and draws a changed file once it is saved.

| Part | Where |
| :-- | :-- |
| Extension host | `src/*.ts`, bundled by `build.mjs` into `dist/extension.js` |
| Webview | `src/webview/`: the editor of `packages/editor` with `VsCodeHost`, built by `ng build` into `dist/webview` |
| Markdown preview | `src/markdown-uml.ts`, a plugin of markdown-it; `media/markdown.css` picks the light or dark picture |
| Messages between them | [`packages/editor-protocol`](../../packages/editor-protocol/src/index.ts) |

## Commands

| What | How |
| :-- | :-- |
| Build | `pnpm --filter cartouche-vscode build` |
| Try it | build, then `code --extensionDevelopmentPath="$PWD/apps/vscode" samples` |
| Unit tests | `pnpm --filter cartouche-vscode test`: the extension host with Vitest, the webview with `ng test`, among them the contract tests of `Host` |
| Tests in VS Code | build, then `pnpm --filter cartouche-vscode e2e`; `-g <name>` runs one |

## Tests in a real VS Code

[`test/`](test/) starts VS Code with the built extension and drives its window with Playwright: it opens a sample of
each kind, changes, saves and undoes it, changes the text beside it, moves and closes the tab, and shows a page with
diagrams in the Markdown preview. They fail on anything a webview's content security policy refuses. The first run downloads the pinned VS Code into `.vscode-test/`; set
`CARTOUCHE_VSCODE_PATH` to the binary of another one.

The gate runs them on Linux under `xvfb-run` (package `xvfb`), so that no window opens.

**On a Mac** (and on Windows) the gate skips them and says so, because they would open windows. To run them there,
allow the windows and leave the mouse and keyboard alone while they run:

```sh
CARTOUCHE_VSCODE_WINDOWS=1 pnpm --filter cartouche-vscode e2e
```

They have only run on Linux so far.
