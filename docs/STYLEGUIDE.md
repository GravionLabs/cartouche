Extends: node_modules/@gravionlabs/helix-ui/styleguide/STYLEGUIDE.md

# UI style guide

Binding for every UI change. Read the base guide named above first, then this file. `pnpm install` puts the base guide below `apps/web/node_modules/` and `packages/editor/node_modules/`, not below the root. This file holds only the rules of Cartouche and its deviations; where it says nothing, the base applies. A deviation not listed here needs a reason in the PR.

The decisions about the frame are in [ADR 0016](adr/0016-application-frame.md).

## Color

- The theme is light, dark or high contrast, chosen or following the system, set by `Theme` of `packages/editor`; a color of app CSS reads in all three.

- No app CSS sets the color of a Helix control; `helix-lint`, part of `pnpm lint`, reports one. The exceptions are the high contrast theme (`packages/editor/src/theme/high-contrast.css`) and the colors of VS Code (`apps/vscode/src/webview/styles.css`), each a `helixAllow` entry of `stylelint.config.mjs` with its reason.

## Tests of the contrast of controls

- axe does not measure the border or the ground of a control; `apps/web/e2e/contrast.spec.ts` does, with the check of Helix, on the views of `contrast.views.ts` in light, dark and high contrast. It runs with `pnpm --filter @gravionlabs/cartouche-web e2e contrast` after `pnpm build`, and in CI with the browser tests.
- A finding is fixed. One that stays is an entry of `apps/web/e2e/contrast-baseline.json`: its key is the last step of the control's selector, with a `reason` that says why the control is still told apart, and `found` with the number of findings per view in light, dark and high contrast. More findings than listed fail, and so do fewer: a stale entry is removed.
- A new dialog, menu or form of the web app gets its view in `contrast.views.ts`.

## Components

- The frame (shell, sidebar, palette, settings) is composed in `apps/web`. `packages/editor` imports neither `@gravionlabs/helix-app` nor anything of Tauri; it offers components and services that the frame places.
- The VS Code extension shows `cx-session-editor` and nothing of the frame.
- A setting is a page of `HxSettingsRegistry` over the existing store (`Theme`, the grid preference); there is no second store for it, and no `provideHxSettings()`.
- A target is at least 24 by 24 px; the one exception is under Deviations.

## UX rules

- A command is written once: the native menu and the command palette take it from the same list.
- In the web and desktop app what needs no answer (the notice of a document, reopened drafts) is a toast (`app-notice-toasts`), which stays 8 s and while it is hovered or focused; errors and questions stay inline until answered. In `cx-session-editor` a notice is a pill.

## Cross-platform

- A shortcut is an entry of the lists of `packages/editor/src/shortcuts/`, or of the kind it belongs to. Tooltips, the dialog of `?`, the native menu and the palette show it from there; [docs/guide/shortcuts.md](guide/shortcuts.md) says the same.
- At 800 px and more the sidebar is docked, and the right panel holds the inspector or the source, chosen in its rail.
- Below 800 px the sidebar starts closed and overlays or is left out, and the inspector floats over the canvas. There is no `hx-mobile-shell`.
- The web app is usable at 320 px: nothing is cut off or covered for good.
- In `cx-session-editor` the inspector floats at every width.

## Deviations

| Base rule | This project | Reason |
| --- | --- | --- |
| STYLEGUIDE.md, Cross-platform: a desktop app picks `hx-app-shell` or `hx-mobile-shell` by `getHxPlatform()`, never by window width | Always `hx-app-shell`; what is docked depends on the width of the window (800 px) | The web app has to stay usable in a narrow window, also where the platform does not say phone ([ADR 0016](adr/0016-application-frame.md)) |
| STYLEGUIDE.md, Tokens: light, dark and the primary color are set through `provideHxTheme` and `HxTheme` | Light, dark and high contrast are set by `Theme`; `provideHxTheme` has `manageDark: false` | Helix knows no high contrast, and VS Code passes its own theme (`Theme.setHostTheme`) |
| platform.md, Ctrl and Cmd: a shortcut is one `hxShortcut`; no app tests `metaKey` or `ctrlKey` itself | The lists of `packages/editor/src/shortcuts/`, matched by their own code, and canvases that test the modifiers | The lists also say where a key applies and hold in VS Code; `HxShortcutRegistry` does not replace them ([ADR 0016](adr/0016-application-frame.md)) |
| platform.md, Platform switch: the app reads no `navigator.platform` | `isMac` reads it for the names of the keys | `packages/editor` also runs in a browser and in VS Code, where nothing provides the platform of Helix |
| STYLEGUIDE.md and this file: a target is at least 24 by 24 px | The two splitters of the frame are only as wide as the gap between its panels (`--hx-panel-gap`); Helix takes the pointer a few px beside it | The keys of the splitter do the same as the pointer, and a 24 px target would lie over the scroll bar and the entries beside it |
