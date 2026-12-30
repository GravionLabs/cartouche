# ADR 0020: The folder explorer

- Status: Accepted
- Date: 2026-12-26
- Issues: #444, #441
- Builds on: [ADR 0003](0003-diagram-kind-and-host.md), [ADR 0004](0004-desktop-shell.md), [ADR 0016](0016-application-frame.md)
- Amends: [ADR 0003](0003-diagram-kind-and-host.md)
- Amended by: [ADR 1017](1017-open-a-referenced-diagram.md) (Proposed): a path relative to the open file, for the reference of a diagram, passed to the host by the ability `linked-files`
- Amended: 2026-12-29 (#789): the web app has no explorer (the table of the abilities and section 7)

## Context

The frame of the app gets a folder explorer ([Feature #441](https://github.com/GravionLabs/cartouche/issues/441)). So far the app reaches single files only. In the desktop app the web part names a file by the number it got when the user chose it (`cartouche_files::Grants`, [the desktop app](../desktop.md#which-files-the-app-can-reach)) and never names a path. A folder is more than a file: whoever can reach it can reach everything in it, so what the web part may do with it has to be settled before it is built.

## Decision

The owner accepted on 2026-12-26 what [issue #444](https://github.com/GravionLabs/cartouche/issues/444) asks of the explorer; this record says how.

### 1. Two abilities of `Host`

| Ability | Methods | Who has it |
| :-- | :-- | :-- |
| `folders` | `openFolder`, `lastFolder`, `listFolder`, `openEntry`, `createFile` | desktop |
| `folder-edit` | `renameFile`, `deleteFile` | desktop |

`folder-edit` is offered only together with `folders`.

```ts
/** A folder, opaque: only the host that made it can use it. */
interface FolderRef { readonly name: string }

interface FileEntry {
  readonly kind: 'file';
  readonly name: string;
  /** Equal to `FileRef.key` of this file once it is open, and the same in the next listing. */
  readonly key: string;
}

interface FolderEntry extends FolderRef {
  readonly kind: 'folder';
  /** The same in the next listing. */
  readonly key: string;
  readonly entries: readonly (FolderEntry | FileEntry)[];
  /** It could not be read; `entries` is then empty. */
  readonly unreadable?: boolean;
}

interface FolderListing {
  readonly root: FolderEntry;
  /** Present when entries are left out; holds the limits that were reached. */
  readonly cut?: { readonly depth?: number; readonly entries?: number };
}

// folders
openFolder(): Promise<FolderRef | null>;              // a dialog; null when cancelled
lastFolder(): Promise<FolderRef | null>;              // the one kept, or null
listFolder(folder: FolderRef, patterns: readonly string[]): Promise<FolderListing>;
openEntry(file: FileEntry): Promise<OpenedFile>;
createFile(folder: FolderRef, name: string, content: string, patterns: readonly string[]): Promise<OpenedFile>;

// folder-edit
renameFile(file: FileEntry, name: string, patterns: readonly string[], open?: FileRef): Promise<FileRef | null>;
deleteFile(file: FileEntry): Promise<void>;
```

Errors are those of [ADR 0003](0003-diagram-kind-and-host.md): `HostUnsupportedError` without the ability, `null` for a cancelled dialog, else `HostError`. A name that is refused or taken is a `HostError` whose message says why. `MemoryHost` has both abilities, and the contract tests of `Host` cover them.

`packages/editor` knows these types only. It imports nothing of Tauri and uses neither `showDirectoryPicker` nor `FileSystemDirectoryHandle`; the rules of `.oxlintrc.json` for that package already refuse all three.

### 2. Desktop: what the web part can reach

- **The folder comes from a dialog of the system**, or is the one the host kept from such a dialog. No command takes a path, and a drop or the command line opens no folder.
- **Entries are numbers.** A listed file gets a number of the same kind as a file the user chose, so that one file has one number and one tab. A folder gets a number that no command for files takes. An unknown number is refused.
- **Only diagrams get a number.** The web part passes the patterns, but it does not decide which are allowed. The build of the desktop app hands the Rust part a list of them, the `filePatterns` of the kinds the app registers, as data; a test fails when the list and the registry differ. The Rust part refuses a call with a pattern that is not in the list. So a web part that asks for `*`, `*.yaml` or `*.development.json` gets nothing. No kind is named in the code of the Rust part.
- **A new or new-to name** (`createFile`, `renameFile`) is a plain file name, checked as `export_path` checks it. It also does not start with a dot and ends as one of the patterns does; a JSON file is not created, and a new name keeps the ending of the old one. An existing file is never replaced, also one that appears between check and write: a file is created with `create_new`, and renamed with a call of the system that refuses an existing target, or not at all. Changing only the case of letters is allowed.
- **No symbolic link leads out of the folder**, because none is followed: symbolic links, and junctions on Windows, are not listed. A number given by a listing stays bound to the folder: at every read, write, stamp, rename and delete the path must still resolve to itself inside the folder, else the call fails with `denied`. So a file or folder that was replaced by a link after the listing is refused too. A file the user also chose by itself, in a dialog or by a drop, is reached as before.
- **Skipped** are hidden files and folders (a leading dot, or hidden by the system) and folders named `node_modules` or `target`. The chosen folder itself may have any name.
- **Limits:** 8 levels of folders below the chosen one, 5,000 listed entries, and 50,000 entries looked at, so that a large folder without diagrams ends too. The folder is walked level by level, off the window thread. A listing that is cut says so in `cut`, and the explorer tells the user which limit was reached.

### 3. What is listed

Files that match the `filePatterns` of the registered kinds, without regard to case, and the folders that hold such a file below them. The explorer collects the patterns from the registry and passes them on, so no kind is named. A folder that cannot be read is listed and marked; a chosen folder that cannot be read is an error. A listing is never silently short.

### 4. Rename and delete

- **Delete moves to the trash of the system** and there is no permanent delete. The app asks first, through `Host.confirm`: only it knows whether the file has unsaved changes. A file the system cannot put into the trash stays, and the message says why. An open tab of a deleted file stays, marked as deleted, and saving it asks for a place.
- **Rename keeps the tab.** With `open`, the ref of the tab, `renameFile` returns the ref of the file under its new name; it remembers the state of the file that `open` remembered, so that a change by another program is still noticed. Without `open` it returns `null`. The editor stops watching the old ref before the call, gives the document the new name and ref, keeps its model, unsaved changes and undo history, and watches again; after a failed rename it keeps and watches the old ref. A document that is being saved is not renamed.

Only listed files are renamed or deleted, never folders.

### 5. Refresh

The explorer lists the folder again when the window gets the focus and by a button. One listing runs at a time, and a request during it leads to one more afterwards. There is **no recursive watcher**. Open files are watched as today.

### 6. The last folder

The desktop host keeps the path of the last folder in the configuration folder of the app, written as `cartouche_files::write` writes; a failure does not fail the opening. `lastFolder` gives it at the start. One that is gone, or that is now reached through a link, is forgotten. Cancelling `openFolder` changes nothing.

### 7. Web

The web app has no explorer, in no browser: the browser host has neither `folders` nor `folder-edit`, also where there is `showDirectoryPicker`. It opens and saves single files. So the view is not shown, **Open Folder…** is not offered, and the chunk of the view is not loaded.

This replaces the first decision ([#789](https://github.com/GravionLabs/cartouche/issues/789)), which gave a browser with `showDirectoryPicker` the ability `folders`, as v0.4.0 has it. That was a second implementation of the abilities that worked in some browsers only; without it the web app is the same in every browser.

## Consequences

- Choosing a folder lets the web part read and write every diagram listed in it, also one the user never opens. It reaches no other file of the folder through these abilities: which names count as diagrams is fixed when the app is built, not by the web part.
- A new kind of diagram, or a new ending of one, also changes the list the build hands to the Rust part.
- `deleteFile` moves a listed file without a question of the system, as `save_file` writes one without it. A faulty web part could put listed diagrams into the trash, from where they can be restored.
- The check of a path and its use are two steps. A program on the same computer that may write into the folder can swap a link in between and so make the app touch a file outside. This is accepted: the program already runs on the computer of the user.
- A file opened from the explorer is a recent file like any other, and opening it from that list follows links as today.
- Diagrams that are symbolic links are not in the tree. They can still be opened by the open dialog.
- Each new command of the desktop app is granted in `capabilities/main.json` and listed in [the desktop app](../desktop.md#permissions).
- `HOST_ABILITIES`, its documentation and the hosts gain the two abilities. Hosts without them, the VS Code one among them, do not change what they do.

## Alternatives

- **Paths in the web part.** It would have to be trusted with every path it sends, instead of with numbers that stand for what the user chose.
- **The file system plugin of Tauri with a scope.** The web part would reach the disk directly; the checks would be a configuration instead of tested code.
- **Following links that stay in the folder.** More diagrams in the tree, for checks of loops and of where each link ends.
- **A recursive watcher.** Costly and different on each system, for a tree that changes seldom.
- **A question by the Rust part before a delete.** A second question after the one of the app, which names the unsaved changes.
- **An explorer in browsers with `showDirectoryPicker`.** Only some browsers have it, and it can neither rename nor delete safely.
