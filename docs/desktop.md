# The desktop app

`apps/desktop` is a [Tauri 2](https://tauri.app) app around the build of the web app ([ADR 0004](adr/0004-desktop-shell.md)). It opens and saves files directly.

## Build and run

Needed: Node.js and pnpm as for the rest of the workspace, Rust, and the [system libraries of Tauri](https://tauri.app/start/prerequisites/) (on Debian and Ubuntu among them `libwebkit2gtk-4.1-dev`).

```sh
pnpm install
pnpm --filter @gravionlabs/cartouche-desktop start   # runs the app with the development server
pnpm --filter @gravionlabs/cartouche-desktop build   # builds apps/desktop/src-tauri/target/release/cartouche-desktop
```

There is no installer yet. `pnpm build` of the workspace leaves the desktop app out; the gate checks its Rust format and the crate for files, not that the app compiles.

## Parts

| Path | What |
| :-- | :-- |
| `apps/desktop/files/` | the crate `cartouche-files`, without Tauri: which files may be touched, reading and writing them |
| `apps/desktop/src-tauri/` | the app: commands, dialogs, drop, the question before closing |
| `apps/web/src/app/host/tauri-host.ts` | `TauriHost`, loaded only inside Tauri |

## Which files the app can reach

The web part cannot name a path. A file gets a number when the user chooses it in a dialog of the system, drops it on the window or starts the app with it (`cartouche-desktop diagram.uml.yaml`), and the commands take that number. An unknown number is refused. The numbers last as long as the app runs. An export of several files writes plain file names into the folder chosen, and asks before it replaces one.

Drafts of unsaved documents are kept in the storage of the web view, as in a browser.

## Writing

The new content goes into a new file beside the old one, which then takes its place in one step. A crash leaves the old file intact; it may leave a hidden `.cartouche-*.tmp` beside it.

- The permissions of the file are kept, and on Unix the owner and group as far as the system allows. A file that is write-protected, or that the user may not write (as one of another user), is not replaced; the editor offers to save it elsewhere.
- A symbolic link stays one; the file it points to is replaced.
- As it is a new file, other hard links keep the old content, and extended attributes and access control lists of the file are not carried over.

## Permissions

The capability [`main.json`](../apps/desktop/src-tauri/capabilities/main.json) grants the window these commands of the app and nothing else: no permission of Tauri itself or of a plugin. The dialog and clipboard plugins are used only from Rust.

| Permission | Lets the web part |
| :-- | :-- |
| `allow-open-files` | show the open dialog and read what the user picks |
| `allow-read-file` | read a file the user chose again, as after a change by another program |
| `allow-save-file` | write a file the user chose |
| `allow-save-file-as` | show the save dialog and write there |
| `allow-export-files` | show a save or folder dialog and write generated files there |
| `allow-file-stamp` | see whether a file the user chose has changed |
| `allow-watch-open-requests` | hear that files were dropped or given at the start |
| `allow-take-open-requests` | read those files |
| `allow-copy-text` | put text on the clipboard |
| `allow-copy-image` | put a picture on the clipboard |
| `allow-set-unsaved` | say whether closing has to ask |

The content security policy is on ([`tauri.conf.json`](../apps/desktop/src-tauri/tauri.conf.json)): scripts, styles, pictures and fonts come from the app only, and nothing is loaded from the network. Inline styles are allowed, as Angular and f-flow set them at run time.

## Closing

With unsaved documents, closing the window or quitting asks first. On macOS the menu item "Quit" closes the window for that reason. Quitting through the Dock, logging out and shutting down on macOS end the app without the question; the drafts are offered at the next start.
