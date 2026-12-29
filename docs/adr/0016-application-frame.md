# ADR 0016: The application frame

- Status: Accepted
- Date: 2026-12-26
- Issues: #443, #441
- Builds on: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0003](0003-diagram-kind-and-host.md), [ADR 0004](0004-desktop-shell.md)
- Amended: 2026-12-29 ([#790](https://github.com/GravionLabs/cartouche/issues/790)), the source in the right panel

## Context

The web app, and with it the desktop app, uses `hx-app-shell` with a toolbar only and a collapsed sidebar (`apps/web/src/app/app.html`). The frame gets more parts ([Feature #441](https://github.com/GravionLabs/cartouche/issues/441)): a sidebar, a command palette and settings. Where they live has to be settled before they are built, because the same editor also runs in VS Code, which brings its own frame.

[Helix App](https://github.com/GravionLabs/helix/blob/main/docs/HELIX-APP.md) offers these parts, among them `HxShortcutRegistry` and a built-in settings page "Appearance". The editor already has its own shortcut lists and its own stores for the theme and the grid.

## Decision

The owner accepted on 2026-12-26:

1. **The frame is composed in `apps/web`.** `packages/editor` imports neither `@gravionlabs/helix-app` (any entry) nor anything of Tauri. It offers components and services, and the frame places them ([ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0003](0003-diagram-kind-and-host.md)).
2. **The VS Code extension keeps `cx-session-editor` unchanged.** It gets none of the frame.
3. **The native menu and the command palette take their commands from one source**: the list of commands of the editor, which the native menu gets today through `Host.setCommands`. A command is not written a second time for the palette. **The shortcut lists of `packages/editor/src/shortcuts/` stay** and are not replaced by `HxShortcutRegistry`.
4. **Settings are pages of `HxSettingsRegistry`** over the existing stores: `Theme` with `THEME_STORAGE_KEY`, which `apps/web/public/theme-boot.js` reads before the first paint, and the grid preference. No built-in appearance store stands beside them, so `provideHxSettings()`, which registers the page "Appearance" with a store of its own, is not used.
5. **The narrow window.** At 800 px and more the sidebar and the inspector are docked. Below that the sidebar starts closed and overlays or is left out, and the inspector floats over the canvas as it does today. There is no `hx-mobile-shell`. The web app stays usable at 320 px.

## Consequences

- Whatever the frame needs from the editor becomes an export of `packages/editor` without a type of `helix-app` in it, the list of commands and the grid preference among them.
- Lint already refuses Tauri in `packages/editor`, but not `@gravionlabs/helix-app`. The first change that builds the frame adds that import to the rule, with a probe file.
- The palette shows the keys of a command, but the shortcut lists and their listeners stay the only ones that run them: `provideHxShortcuts` is not added. A user cannot change a shortcut.
- The settings offer what the stores have. Density and font settings of the Helix page "Appearance" are not offered.
- The desktop window is at least 720 px wide, so the desktop app has the narrow layout too, from 720 to 799 px.
- The docked inspector from 800 px on is new: today it floats at every width. The extension keeps it floating.

## Alternatives

- **The frame in `packages/editor`.** The extension would have to switch it off, and the editor would depend on the frame of an application.
- **`HxShortcutRegistry` for all keys.** Users could change them, but the lists also say where a key applies, feed the dialog of `?` and the guide, and hold in VS Code, which has no frame.
- **The built-in page "Appearance".** It knows no high contrast and would keep a second copy of the theme that `theme-boot.js` does not read.
- **`hx-mobile-shell` for narrow windows.** A second layout to build and test, while the editor is meant for a large screen.

## Amendment: the source in the right panel (#790, 2026-12-29)

From 800 px on the right panel holds the inspector or the source, one at a time, chosen in its rail; the choice of the open one closes it. The panel has one width, whichever of the two it shows: 320 px at first, at least 280 px and at most what the sidebar and the editor leave. A stored inspector width is taken over, else a stored source width, within those limits. The source beside the canvas below 800 px keeps its own width. The toolbar on top then has no **Source** button. Below 800 px, where there is no rail, and in `cx-session-editor` nothing changes: the source opens beside the canvas and the inspector floats.

`packages/editor` offers the source as `cx-docked-source-panel`, as it offers `cx-inspector-panel`, and the shell leaves its own column out (`dockedSource`). The one of the two that is not shown stays mounted, hidden from sight, keyboard and screen readers, so that typed text and a starting walkthrough are not lost. Both at once beside each other was left out: the activity bar of Helix marks one item as active.

