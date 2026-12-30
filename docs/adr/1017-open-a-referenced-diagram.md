# ADR 1017: Opening the diagram a reference names

- Status: Proposed
- Date: 2026-12-30
- Issues: #1017, #580
- Builds on: [ADR 0003](0003-diagram-kind-and-host.md), [ADR 0004](0004-desktop-shell.md), [ADR 0020](0020-folder-explorer.md)
- Amends: [ADR 0003](0003-diagram-kind-and-host.md) (the ability `linked-files`), [ADR 0008](0008-additions-to-version-1.md) (what the field `file` of a reference means), [ADR 0020](0020-folder-explorer.md) (a path relative to the open file is passed to the host)

## Context

[ADR 0008](0008-additions-to-version-1.md) lets a reference of a sequence diagram name another diagram with the field `file`, a relative path. Nothing opens it: the field is text, and validation warns when it is absolute or has a scheme.

[ADR 0020](0020-folder-explorer.md) says that no command of the desktop app takes a path, and that the web part reaches a file only by the number it got when the user chose it. [ADR 0003](0003-diagram-kind-and-host.md) has no ability to open a file by a name that comes from a document. So a reference cannot be followed, and the question is how it may be, and what no document may reach.

## Decision

### 1. The ability `linked-files` of `Host`

One call:

```ts
// linked-files
openLinked(open: FileRef, path: string, patterns: readonly string[]): Promise<OpenedFile | null>;
```

- `open` is the file that holds the reference, as the host gave it.
- `path` is the relative path of the reference, as written in the file.
- `patterns` are the `filePatterns` of the registered kinds, as for `createFile` in [ADR 0020](0020-folder-explorer.md).
- The result is the opened file. Where the host shows the file itself, the result is `null` and the host has done the showing.
- Errors are those of [ADR 0003](0003-diagram-kind-and-host.md): `HostUnsupportedError` without the ability, `HostError` when the path does not resolve inside the reach below. A reference that cannot be followed is shown as an error at the reference, not as a failed opening of the document.

The ability is offered by the desktop app and by VS Code. The web app does not offer it. Its host has no folders, so no reach can be stated for it.

### 2. The reach

`path` is always resolved from the folder of the open file, never from the opened folder. The result is then checked against the reach: a file opens only in this reach, in this order:

1. inside the folder opened in the app that holds the open file (the folder of `openFolder` in [ADR 0020](0020-folder-explorer.md), or the workspace folder in VS Code);
2. else inside the folder of the open file and below it.

The opened folder is only the limit of the reach, not the base of the path: a reference `login.yaml` in `diagrams/a.yaml` opens `diagrams/login.yaml`, and a file of that name at the root does not win.

Further rules, for both hosts:

- **Never absolute**, never with a scheme (`file:`, `http:`, and the like), never a Windows drive or UNC path, and no `..` segment that leads out of the reach. An empty path is refused.
- **Never through a link that leads outside** the reach. Links are checked as [ADR 0020](0020-folder-explorer.md) checks them: the path must resolve to itself inside the reach at the time of the call.
- **Only files with the ending of a diagram**: a name must match one of the `patterns`, without regard to case. Any other file is refused, also when it exists.
- **Only after the user pressed the entry** of the reference. Loading or saving a document opens nothing.

A path that fails a rule is a `HostError`; the message says which rule, and names no path outside the reach.

### 3. What no document can reach

A document can name a file only inside the reach. It cannot name a file outside the opened folder, a system file, a file behind a scheme, nor make the app open anything without a press of the user. The web part never sees a path of the host: it passes the relative text of the document and gets back an opened file.

### 4. Per host

- **Desktop app:** the Rust part resolves `path` against the folder of the open file, then checks the result against the reach of the folder of the grant. The web part does not know the folder's path. The checks of [ADR 0020](0020-folder-explorer.md) apply, and the list of patterns is the one the build hands to the Rust part.
- **VS Code:** the extension resolves `path` against the folder of the open file, then checks the result against the reach of the workspace folder, with the same rules, and opens the file in VS Code. It returns `null`.
- **Web app:** no `linked-files`. The entry of a reference is shown as text, and no opening is offered.

## Alternatives

- **The web part asks for any path.** It would have to be trusted with every path it sends, and the host would open what the document names. [ADR 0020](0020-folder-explorer.md) rejects the same for the explorer, for the same reason. Not taken.
- **Only files in the folder of the open file, never below.** Simpler, but a reference from a file in `diagrams/` to `diagrams/shared/login.yaml` would need the folder that holds both. The reach above covers that case without any path outside the opened folder. Not taken.
- **Following a reference on load, so that a document opens its referenced diagrams at once.** It opens files the user did not ask for and makes the open of a document read other files. Not taken; the press of the user is required.
