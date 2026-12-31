# The desktop app

`apps/desktop` is a [Tauri 2](https://tauri.app) app around the build of the web app ([ADR 0004](adr/0004-desktop-shell.md)). It edits class, sequence, state, activity, component, use case, deployment, entity-relationship and C4 context and container diagrams, data flow diagrams, mind maps and flowcharts, opens and saves their files directly, has a native menu, keeps the recent files and the open file tabs and the size and place of its window. Its status bar shows the version and offers [updates](#updates).

## Build and run

Needed: Node.js and pnpm as for the rest of the workspace, Rust through [rustup](https://rustup.rs) (it installs the version pinned in [`rust-toolchain.toml`](../rust-toolchain.toml)), and the [system libraries of Tauri](https://tauri.app/start/prerequisites/) (on Debian and Ubuntu among them `libwebkit2gtk-4.1-dev`).

```sh
pnpm install
pnpm --filter @gravionlabs/cartouche-desktop start   # runs the app with the development server
pnpm --filter @gravionlabs/cartouche-desktop build   # builds apps/desktop/src-tauri/target/release/cartouche-desktop
```

`pnpm build` of the workspace leaves the desktop app out, and the gate checks of its Rust only the format and the crate for files (the crate only when the change reaches it, with `--changed`). The app is compiled, linted, tested (`cargo test --locked` in `apps/desktop/src-tauri/`) and [started](#the-check-of-the-start) by the workflow [`desktop.yml`](../.github/workflows/desktop.yml) on Linux, on every pull request and every push to a release branch that changes `apps/desktop/`, the web host (`apps/web/src/app/host/`), `pnpm-lock.yaml` or the workflow. The [release workflow](releasing.md) builds it for all systems, on a pull request that changes `apps/desktop/` among others.

## The check of the start

With the environment variable `CARTOUCHE_START_CHECK` set to the path of a result file, the app writes into that file the path of the diagram it was started with, once the canvas has drawn its elements, and ends with exit code 0. It writes nothing for a diagram that cannot be read or shown or has no elements, or after an unexpected error, and then does not end by itself. A result file that cannot be written ends it with exit code 1. With the variable set it looks for no [update](#updates). Without the variable it writes no such file and does not end by itself.

[`desktop.yml`](../.github/workflows/desktop.yml) starts the app it has built this way, on Linux, with a sample:

```sh
apps/desktop/scripts/start-check.sh apps/desktop/src-tauri/target/debug/cartouche-desktop samples/shop.er.yaml
```

[The script](../apps/desktop/scripts/start-check.sh) needs `xvfb-run` and `dbus-run-session`. It gives the app a display, a session bus and a home folder of its own, ends it after 60 seconds, and fails unless the app has ended with 0 and the result file names that diagram; it prints what the app wrote.

## Installers

Each [release](https://github.com/GravionLabs/cartouche/releases/latest) carries them:

| System | File |
| :-- | :-- |
| macOS, Apple silicon | `Cartouche_<version>_aarch64.dmg` |
| macOS, Intel | `Cartouche_<version>_x64.dmg` |
| Windows | `Cartouche_<version>_x64-setup.exe` |
| Linux | `Cartouche_<version>_amd64.deb`, `Cartouche_<version>_amd64.AppImage` |

The Windows installer is not signed: SmartScreen warns, and "More info" → "Run anyway" starts it. The macOS app is signed and notarized once the [Apple secrets](releasing.md#sign-the-macos-app) are set; until then macOS opens it only after System Settings → Privacy & Security → "Open Anyway". The app [updates itself](#updates), except when it was installed from the `.deb`.

## Updates

The app looks for an update once at each start, and when you press "Check for updates" in the status bar. A newer version shows there beside the version, as "Update <version>". It is downloaded and installed only when you then press "Install and restart"; the app restarts with the new version.

- **Unsaved documents.** With one, nothing is installed, and the message says to save or close them first. While an update is installed, the window takes no input.
- **Without a network** the app starts as usual. A look at the start that fails is not shown; one you asked for says what failed.
- **What it sends.** A look asks GitHub for `latest.json` of the latest release ([the update files](releasing.md#update-files)), and an installation downloads the file named there. The requests carry nothing about you or your documents, not even the version or the system: only the name and version of Tauri's updater as the user agent. GitHub sees your IP address, as with every download.
- **Safety.** The downloaded file is installed only if it is signed with the key whose public half is part of the app. A download that fails or breaks off changes nothing: the installed version stays.
- **Linux, `.deb`.** The app looks for nothing and offers no update, as it cannot replace a package of the system. Download the `.deb` of the [latest release](https://github.com/GravionLabs/cartouche/releases/latest) and install it over the old one, for example with `sudo apt install ./Cartouche_<version>_amd64.deb`.

It also looks for nothing during [the check of the start](#the-check-of-the-start). The web app and the VS Code extension have no updater.

## Parts

| Path | What |
| :-- | :-- |
| `apps/desktop/files/` | the crate `cartouche-files`, without Tauri: which files may be touched, reading, writing, creating, renaming and deleting them, the recent files, the file tabs of the session, listing a folder, the arrangement of the menu, the place of the window |
| `apps/desktop/src-tauri/` | the app: commands, dialogs, drop, the menu, the window, the question before closing |
| `apps/web/src/app/host/tauri-host.ts` | `TauriHost`, loaded only inside Tauri |

## Which files the app can reach

The web part cannot name a file by its path, but for a [reference in a diagram](#references). A file gets a number when the user chooses it in a dialog of the system, drops it on the window, starts the app with it (`cartouche-desktop diagram.uml.yaml`, also while the app runs: there is one app, and it opens the file) or opens it in the file manager, when it is listed in a folder the user chose, or when the user opens it by a reference, and the commands take that number. An unknown number is refused. The numbers last as long as the app runs. An export of several files writes plain file names into the folder chosen, and asks before it replaces one.

A new diagram and a new name are a plain file name that does not start with a dot and has the ending of a diagram, for a new name that of the old one; a JSON file gets neither. No file is replaced: a new one is made only where there is none, and a rename makes the new name as a hard link, which the system refuses for a name that is taken, before it removes the old one. On a file system without hard links, such as FAT, nothing is renamed. Only a file of a listing is renamed; it keeps its number, so its tab, and its place among the recent files.

Only a file of a listing is deleted, after a question of the app, and only into the trash of the system (crate `trash`: the Recycle Bin on Windows, the Trash on macOS, the freedesktop.org trash on Linux). There is no permanent delete: a file the system cannot put there stays, and the message says why. It leaves the recent files, and its tab stays, marked as deleted.

A file larger than 5 MB, the limit of every diagram, is refused with a message from its size, without being read. One that grows past it while it is open is still reported as changed.

The web part does see where such a file is: with each one it reads or saves it gets the path, with the home folder as `~`, for display only. The tooltip of the tab shows it, and tabs with the same name show their folder. No command accepts it, so it opens nothing. A list of recent files carries names only. A draft carries the name of its file, the token that binds it to the file again (see below) and the text the file had; no path.

The last ten files opened or saved under a new name are kept in the file `recent-files` in the configuration folder of the app, so that the menu and the empty page offer them after a restart too. The web part names one by an id from that list; only a file on it can be opened this way. One that is gone is taken off the list.

### Folders

A folder is chosen in a dialog of the system ([ADR 0020](adr/0020-folder-explorer.md)), which the view [Explorer](guide/editor.md#explorer) shows. A listing holds the files that match a pattern of a diagram, without regard to case, and the folders that hold one. The patterns the web part may ask for are fixed when the app is built ([`desktop-file-patterns.json`](../apps/web/src/app/host/desktop-file-patterns.json)). Hidden files and folders and folders named `node_modules` or `target` are skipped, and no symbolic link or junction is listed. A file or folder of a listing is reached only while its path still resolves to itself inside the folder; a file the user also chose by itself is reached as above. A listing ends at 8 levels of folders, 5,000 entries or 50,000 entries looked at, and says so. A folder that cannot be read is listed and marked.

The path of the last folder is kept in the file `last-folder` in the configuration folder of the app and offered again at the next start; one that is gone, or now reached through a link, is forgotten.

### References

A reference in a sequence diagram names another diagram by a relative path ([ADR 1017](adr/1017-open-a-referenced-diagram.md)). When the user presses "Open diagram", the command `open_linked` takes the number of the open file and that path, as the document has it. It is the only command that takes a path from the web part, and the text may come from someone else, so the Rust part ([`linked.rs`](../apps/desktop/files/src/linked.rs)) checks it:

- The path starts at the folder of the open file. It stays inside the folder opened since the start of the app that holds the open file, the outermost if there are several, or else inside the folder of the open file and below it.
- Refused by its text alone, before the disk is asked: an empty or absolute path, a scheme or drive, a NUL, a backslash, a `..` that leaves that folder, also when the path comes back, a name with a leading dot, and a file without the ending of a diagram.
- Refused before it is read: a link, wherever it leads, a hidden file or folder, and anything but a regular file.
- What leads outside gets one answer, whether or not there is a file. Only for a path inside does the app say that the file is missing.
- The file is opened first, and the system is asked where the opened file is. It is read only when that is the place that was checked, so a link swapped in between opens nothing.

The file gets a number, bound to the folder it had to stay in, as a file of a listing is; its folder and the files beside it get none. It is a recent file and has a tab like any other. It can be renamed and deleted only once a listing holds it.

## The files of the last session

The app opens the files of the last session again, in the order of their tabs and with the same one in front. Each change of the tabs, their order or the one in front is stored in the file `open-files` beside `recent-files`, in one step; lines of a damaged file that cannot be understood are ignored. The web part names a file of it by a token that says nothing about its path: it gets one only for a file the user chose, one listed in a folder the user chose or one opened by a reference, and opens only what has one.

The drafts come back first, each bound to its file again, so that saving writes there. For that a draft holds the token of its file and the text the file had when the draft was last based on it. If the file holds another text by now, the app says that it has changed, and saving asks before it overwrites. A draft whose file is gone or cannot be read, whose token is not known, or that was written by an earlier version opens without its file: saving asks for the place. A file whose unsaved changes a draft holds has one tab, that of the draft. A file that is gone or cannot be read is left out with a message, and is no longer stored. A file the app is started with comes to the front, and no file gets two tabs.

Each reopened tab has the zoom and the place it was left with. They are kept in the storage of the web view, by the token of the file and the id of the draft.

Drafts of unsaved documents are kept in the storage of the web view, as in a browser.

## Opening from the file manager

A file opened while the app runs gets a tab; one that is open already comes to the front. The Linux `.deb` registers the app for diagrams and the macOS app for YAML files; the AppImage and the Windows installer register nothing. A diagram is a `*.uml.yaml` file (class, sequence, state, activity, component, use case and deployment diagrams), a `*.er.yaml` file (entity-relationship diagrams), a `*.c4.yaml` file (C4 diagrams), a `*.dfd.yaml` file (data flow diagrams), a `*.mindmap.yaml` file (mind maps) or a `*.flow.yaml` file (flowcharts), and most systems know only the last part, `.yaml`. Cartouche does not make itself the program for every YAML file.

- **macOS.** The app bundle offers itself for YAML files as an alternative, never as the default: [`tauri.macos.conf.json`](../apps/desktop/src-tauri/tauri.macos.conf.json). Build it with `pnpm --filter @gravionlabs/cartouche-desktop exec tauri build --bundles app` and move `Cartouche.app` from `src-tauri/target/release/bundle/macos/` to Applications. To open one diagram by a double click, select it in the Finder, choose File → Get Info, pick Cartouche under "Open with" and do **not** press "Change All…". Right click → Open With does it once.
- **Linux, `.deb`.** Nothing to do. The package declares a type of its own for each of `*.uml.yaml`, `*.er.yaml`, `*.c4.yaml`, `*.mindmap.yaml`, `*.flow.yaml` and `*.dfd.yaml` (the files of [`apps/desktop/linux/`](../apps/desktop/linux/)) and installs a desktop entry that names these six types and takes files, so "Open With" of the file manager offers Cartouche for them. It does not offer it for other YAML files. Where no other program claims these types, a double click opens the diagram in Cartouche; if one does, choose it once in the file manager's properties of such a file.
- **Linux, AppImage.** It registers nothing by itself. Put it on the `PATH` as `cartouche-desktop` (`chmod +x`, then for example `ln -s "$PWD/Cartouche_<version>_amd64.AppImage" ~/.local/bin/cartouche-desktop`), and in a checkout of this repository declare the types and make Cartouche their program:

  ```sh
  xdg-mime install --mode user apps/desktop/linux/cartouche-uml.xml
  xdg-mime install --mode user apps/desktop/linux/cartouche-er.xml
  xdg-mime install --mode user apps/desktop/linux/cartouche-c4.xml
  xdg-mime install --mode user apps/desktop/linux/cartouche-mindmap.xml
  xdg-mime install --mode user apps/desktop/linux/cartouche-flowchart.xml
  xdg-mime install --mode user apps/desktop/linux/cartouche-dfd.xml
  cp apps/desktop/linux/cartouche.desktop ~/.local/share/applications/
  xdg-mime default cartouche.desktop application/x-cartouche-uml+yaml application/x-cartouche-er+yaml application/x-cartouche-c4+yaml application/x-cartouche-mindmap+yaml application/x-cartouche-flowchart+yaml application/x-cartouche-dfd+yaml
  ```

- **Windows.** It knows only the last part. Choose right click → Open with → Choose another app → `cartouche-desktop.exe` and "Just once", or drop the file on the window.

## Menu and window

The title of the window is the name of the document shown, `<name> — Cartouche`, with `•` before it while the document is unsaved, and `Cartouche` without a document.

The menu has the commands of the editor, with the keys of those that use `Ctrl` (`Cmd` on macOS); keys without it stay with the page, as a menu would take them from text fields. On macOS the menu of the app comes first; elsewhere "Quit" ends the menu "File". "Settings…" (`Ctrl+,`, `Cmd+,`) is in the menu of the app on macOS and in "File" elsewhere. "View" has "Command Palette", "Toggle Sidebar", "Toggle Inspector" and "Toggle Source", which do what the search button, the sidebar's button in the activity bar and the buttons for the inspector and the source at the right edge do. A window narrower than 800 pixels has no buttons at the right edge: the inspector floats over the canvas, so "Toggle Inspector" is greyed out there, while "Toggle Source" does what the "Source" button in the header does and is greyed out only without a document. Cut, copy, paste and select all are the items of the system.

The window is at least 720 wide and 480 high. Its size and place are kept in the file `window` beside the recent files; a smaller size saved there is raised to these. A window whose top edge would be on no screen comes to the middle of the main one.

## Writing

The new content goes into a new file beside the old one, which then takes its place in one step. A crash leaves the old file intact; it may leave a hidden `.cartouche-*.tmp` beside it.

- The permissions of the file are kept, and on Unix the owner and group as far as the system allows. A file that is write-protected, or that the user may not write (as one of another user), is not replaced; the editor offers to save it elsewhere.
- A symbolic link stays one; the file it points to is replaced.
- As it is a new file, other hard links keep the old content, and extended attributes and access control lists of the file are not carried over.

## Permissions

The capability [`main.json`](../apps/desktop/src-tauri/capabilities/main.json) grants the window these commands of the app and the two of the updater in the [plugin of Helix](https://github.com/GravionLabs/helix), and nothing else: no permission of Tauri itself or of another plugin. The plugin's default set, which would also read and write files, is not granted. The dialog and clipboard plugins are used only from Rust.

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
| `allow-recent-files` | list the names of the recent files |
| `allow-open-recent` | read a file of that list |
| `allow-open-folder` | show the folder dialog and list what the user picks |
| `allow-last-folder` | list the folder picked last again |
| `allow-list-folder` | see the names of the diagrams in a folder picked, and of the folders that hold them |
| `allow-open-entry` | read a listed diagram |
| `allow-create-file` | make a new diagram in a folder picked or listed in one |
| `allow-rename-file` | give a listed diagram another name |
| `allow-delete-file` | move a listed diagram to the trash |
| `allow-open-linked` | read the diagram that a [reference](#references) in an open file names by a relative path |
| `allow-watch-menu` | hear which command of the menu was chosen |
| `allow-set-menu` | say which commands the menu shows |
| `allow-set-title` | set the title of its window |
| `allow-print-window` | show the print dialog of the system for the window, which prints the [diagram alone](guide/editor.md#print) |
| `allow-session-token` | get the token of a file the user chose |
| `allow-read-session` | list the file tabs of the last session, by token and name |
| `allow-write-session` | store the file tabs |
| `allow-open-session-file` | read a file that has a token |
| `allow-app-version` | read the version of the app |
| `allow-report-shown` | say that a file is drawn; heeded only by the [check of the start](#the-check-of-the-start) |
| `allow-updates-itself` | ask whether this installation can [update itself](#updates) |
| `helix:allow-update-check` | look for an update |
| `helix:allow-update-install` | download and install the update found, and restart |

The content security policy is on ([`tauri.conf.json`](../apps/desktop/src-tauri/tauri.conf.json)): scripts, styles, pictures and fonts come from the app only, and the page loads nothing from the network; the [look for an update](#updates) is made by the Rust part. Inline styles are allowed, as Angular and f-flow set them at run time. `'wasm-unsafe-eval'` in `script-src` allows WebAssembly to be compiled, and `'self'` in `connect-src` lets the page fetch files of the app: both are for the parser that reads [C# files](guide/class-diagrams.md#from-c), which is part of the app and loaded only when such a file is opened. JavaScript from text (`'unsafe-eval'`) stays forbidden. [A test](../apps/desktop/scripts/content-policy.test.mjs) compares this policy and that of the [container](self-hosting.md#behind-a-proxy-with-another-path) with the expected text.

## Closing

With unsaved documents, closing the window or quitting asks first. On macOS the menu item "Quit" closes the window for that reason. Quitting through the Dock, logging out and shutting down on macOS end the app without the question; the unsaved diagrams are open again at the next start.
