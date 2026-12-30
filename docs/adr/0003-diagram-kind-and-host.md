# ADR 0003: The contracts DiagramKind and Host

- Status: Accepted
- Date: 2026-12-22
- Issues: #12, #2, #1, #19
- Builds on: [ADR 0001](0001-stack-workspace-and-packages.md), [ADR 0002](0002-uml-document-format.md)
- Amended by: [ADR 0005](0005-embeddable-viewer-and-json.md) (Accepted): the viewer and JSON; [ADR 0020](0020-folder-explorer.md) (Accepted): the abilities `folders` and `folder-edit`; [ADR 0975](0975-notes-and-frames.md) (Accepted): the optional field `annotations` of `DiagramKind` and `DiagramLayout`; [ADR 1017](1017-open-a-referenced-diagram.md) (Proposed): the ability `linked-files`

## Context

The core has to stay free of two things: of concrete kinds of diagrams, so that Ariadne's sagas can join later without a rebuild, and of concrete shells, so that one editor runs in a browser, in VS Code and in Tauri.

In Ariadne both are mixed in. Its shell, drafts and source panel are written for the saga model. `FileStorage` and `EditorHost` are a good start for the shells, but the file dialogs know `*.saga.yaml`, and the messages to VS Code contain "go to C# code".

## Decision

Two contracts. The interfaces below show the shape; names of helper types may change while they are implemented, the division may not.

### `DiagramKind`: the part without a framework (`packages/format`)

```ts
interface DiagramKind<T, L extends DiagramLayout = DiagramLayout> {
  readonly id: string;                         // the value of `kind`
  readonly label: string;                      // for menus and dialogs
  readonly filePatterns: readonly string[];    // for dialogs only, never to choose the reader
  claims?(document: unknown): boolean;         // documents without `kind`, ADR 0002

  create(name: string): T;
  parse(text: string): { model: T; notes: readonly string[] };  // throws DiagramFormatError
  serialize(model: T): string;
  validate(model: T): readonly Finding[];
  layout(model: T): L;

  pathOf(model: T, elementId: string): DocumentPath | undefined;
  elementAt(model: T, path: DocumentPath): string | undefined;
  carry?(from: T, to: T, ids: readonly string[]): readonly string[];
  readonly linkedFiles?: LinkedFileSupport<T>; // the other files a document names
  diff?(from: T, to: T, options?: { positions?: boolean }): DiagramDiff;
  diffSvg?(from: T, to: T, options: SvgOptions): string;
  part?(model: T, ids: readonly string[]): T | undefined;

  svg(model: T, options: SvgOptions): string;
  readonly exporters: readonly Exporter<T>[];
  readonly importers?: readonly Importer<T>[];
}

interface Importer<T> {
  readonly id: string;
  readonly label: string;
  readonly filePatterns: readonly string[];    // the files it reads, for dialogs
  readonly together?: boolean;                 // the files picked in one go are one document
  accepts?(files: readonly InputFile[]): boolean;  // tells apart importers of the same files
  import(files: readonly InputFile[]): Imported<T> | Promise<Imported<T>>;
}
```

- `T` is immutable. The shell stores it, compares it by identity and never looks inside.
- `DiagramLayout` has the bounds of the diagram and the rectangle of each element by id. That is enough for the shell to fit the view and to show an element. A kind adds what its own canvas needs.
- `pathOf` and `elementAt` connect diagram, source panel and findings.
- `carry` is for a kind whose element ids do not all hold across two models of a document, such as the fragments and notes of a sequence diagram, named by their position: it finds the elements again in a newer text of the host, so that the selection never moves to another one (#158).
- `linkedFiles` is for a kind whose documents name other files, as the reference of a sequence diagram does: `paths` lists the relative paths of a model, and `findings` says what is wrong once the caller has looked them up. The kind reads no file, so `validate` has none of these findings (#1018).
- `diff` says which elements two models differ in, matched by their ids, with old and new values of the changed fields; positions are counted and only listed on request (#204). `cartouche diff` puts it in words; a picture and the editor can use the same data.
- `diffSvg` draws both models in one picture and marks what was added, removed and changed; without a difference it is the `svg` of `to`. A kind without it cannot be drawn by `cartouche diff --to` (#205).
- `part` makes a smaller model from a selection, to be drawn alone: the export menu offers "Selection only" for SVG and PNG with it (#201). It gives `undefined` when the selection has nothing to draw by itself, and a kind without it has no such choice. The model it gets is not changed.
- `svg` is a function of its own and synchronous, because the Markdown preview of VS Code cannot wait. PNG is made from it by the shell.
- An `Exporter` has an id, a label and a function that returns one or more files, now or later. It gets the base name of the document's file to name them after. Mermaid and Markdown are exporters.
- An element id is the kind's own name for an element, unique among all elements of a model, whether box or line. It need not be an id of the file.
- `SvgOptions` has a `theme`, which a kind without a dark drawing ignores, and an `idPrefix` for the ids inside the SVG, so that several drawings can share a page.
- An `Importer` names the files it reads and returns a model with notes. With `together` it gets all files of one dialog that it reads and makes one model of them, as source code needs it; without, each file becomes a document of its own (#998).

`createKindRegistry(kinds)` holds the kinds of a program. `openDocument(text, registry)` is the only way from a text to a model.

### `DiagramEditorKind`: the editor part (`packages/editor`)

```ts
interface DiagramEditorKind<T> {
  readonly id: string;                         // as the kind has them; needed before the chunk
  readonly label: string;
  readonly filePatterns: readonly string[];
  load(): Promise<DiagramEditorModule<T>>;     // a lazy chunk
}

interface DiagramEditorModule<T> {
  readonly kind: DiagramKind<T>;              // YAML, layout and drawing come with the chunk
  readonly canvas: Type<unknown>;
  readonly inspector: Type<unknown>;
  readonly providers: readonly (Provider | EnvironmentProviders)[];  // one set per open document
  readonly panels?: readonly PanelContribution[];
  commands?(): readonly CommandContribution[];
  readonly shortcuts?: readonly Shortcut[];   // those only this kind has
  layout?(): LayoutContribution;
  details?(): DetailsContribution;
  searchable?(): Signal<readonly SearchableElement[]>;
}

interface SearchableElement {
  readonly id: string;                         // an element of the layout
  readonly texts: readonly string[];           // what it is found by
}

interface DetailsContribution {
  readonly name: Signal<string>;
  readonly description: Signal<string>;       // empty when there is none
  setName(name: string): void;                // an empty name changes nothing
  setDescription(description: string): void;  // an empty text removes it
}

interface CommandContribution {
  readonly id: string;
  readonly label: string;                      // name and tooltip of the button
  readonly icon: string;                       // the `d` of a 24×24 SVG path
  readonly group: 'edit' | 'layout' | 'problems';
  readonly shortcut?: string;                  // shown in the tooltip
  readonly enabled?: Signal<boolean>;
  run(): void;
}
```

Changed with #110: the editor part holds no `DiagramKind` itself, so that reading, writing, layout and drawing of a kind are not part of the first bundle. A file is read after the chunks of all kinds are loaded, as only its content says which kind it is.

- The shell loads the module before it creates the injector of a document. The canvas and the inspector get the `DocumentStore<T>`, the selection and the `Host` by injection.
- Undo, saved state, drafts, tabs, source panel, problems and the export menu belong to the shell and work only through the contract.
- The windows of a program share the storage of the drafts (#221). A window `claim`s each draft it opens or writes and keeps it until it `release`s it or is gone; a draft another window has is neither opened nor removed.
- `panels` and `commands` are the place for what only one kind offers.
- `commands` adds buttons to the floating toolbar over the canvas (#73). The shell calls it once per open document, in its injector. The toolbar holds undo, redo, zoom, fit and full screen for every kind; the groups keep Ariadne's order: `edit` (delete and the like, before undo and redo), `layout`, `problems`, then the view. The `shortcut` of a command joins the one list of shortcuts (#77): the toolbar listens for it, and the tooltip and the dialog of `?` show it. A command `delete` gets the keys for deleting the selection.
- `shortcuts` are the keys only this kind has and its canvas listens for. The shared list holds those that work for every kind. The dialog of `?` shows the shared ones and those of the active document, from `shortcuts` and the commands; without a document only those that work then.
- `layout` gives direction, spacing and "lay out anew" of a document (#78). The shell shows the layout menu for a kind that has it. The grid menu is the same for every kind; the grid is a choice on the device.
- `details` gives name and description of a document (#79). The shell shows a card at the top left of the canvas for a kind that has it: the name, editable in place, folding out for the description. Each change is one undo step. The card tells `CanvasControls` what it covers, so that Fit keeps the diagram below it.
- `searchable` gives the elements of a document and the texts they are found by, in the order of the hits (#197). The shell has the search field over the canvas, its key and its button for a kind that has it; it selects a hit and has the canvas reveal it. It is a signal, so that the texts are collected once per change of the model and only while the field is open. The registry of the documents adds the notes and frames that `DiagramKind.annotations` lists (#987), and to the `commands` of such a kind those that add notes and frames; its `delete` then takes them too (#988).
- The toolbar reaches the canvas of a document through `CanvasControls`, where a `cx-canvas` registers itself. A canvas that is not a `cx-canvas` has no zoom and fit.

### `Host`

```ts
type HostAbility =
  | 'files' | 'save-in-place' | 'watch' | 'recent-files' | 'drafts'
  | 'clipboard-image' | 'native-menu' | 'print' | 'open-requests' | 'document-session' | 'file-session';

interface Host {
  readonly abilities: ReadonlySet<HostAbility>;

  open(options: OpenOptions): Promise<readonly OpenedFile[] | null>;
  save(ref: FileRef, content: string, options?: { overwrite?: boolean }): Promise<FileRef>;
  saveAs(suggestedName: string, content: string): Promise<FileRef | null>;
  exportFiles(files: readonly OutputFile[]): Promise<boolean>;
  watch(ref: FileRef, changed: () => void): () => void;       // by others only
  read(ref: FileRef): Promise<OpenedFile>;                     // with `watch`: the file as it is now
  onOpenRequest(open: (file: OpenedFile) => void, failed?: (error: HostError) => void): () => void;  // file manager, second start, drop

  recentFiles(): Promise<readonly RecentFile[]>;
  openRecent(file: RecentFile): Promise<OpenedFile | null>;
  readonly drafts?: DraftStorage;
  readonly fileSession?: FileSessionStorage;                  // with `file-session`

  confirm(question: Question): Promise<string | null>;          // the id of the chosen answer
  copy(content: ClipboardContent): Promise<void>;
  print(page: PrintPage): Promise<void>;                        // with `print`: its dialog, for the page alone
  setCommands(commands: readonly MenuCommand[]): void;

  readonly session?: DocumentSession;
  extension<X>(token: HostExtensionToken<X>): X | undefined;
}
```

**How a host says what it cannot do:**

| Case | Answer |
| :-- | :-- |
| It never can | the ability is missing from `abilities`; the shell does not offer the action. A call anyway fails with `HostUnsupportedError`. |
| The user cancelled | `null` (or `false`), no error |
| It failed this time | `HostError` with a code: `denied`, `not-found`, `changed-on-disk`, `no-space`, `other` |

Added with #48: a `MenuCommand` names the part of the menu it belongs to (`group`), so that a host can arrange it as its system does; the recent files are commands of the group `Recent`. A `FileRef` may have a `key`, equal for the same file, so that a file that is open comes to the front.

- `FileRef` is opaque and remembers the state of the file when it was read. `save` fails with `changed-on-disk` if the file has changed since; the shell then asks, and `overwrite` carries the answer. A `FileRef` with `readOnly` is saved with `saveAs`.
- **The files of the last session** (#462): with `file-session`, `FileSessionStorage` gives the token of a file the user chose, which opens the same file in a later run, and keeps the list of the file tabs with the one in front. The list is written in one step and opens only files that have a token. `TauriHost` alone offers it; its Rust part keeps the list, as the web part never names a path.
- **VS Code owns the document itself.** It has the ability `document-session` instead of `files`: `DocumentSession` gives the text with a version, reports changes and takes an edit together with the version it was made on. Undo, saving and the unsaved state then belong to VS Code, and the shell turns its own off.
- Hosts: `BrowserHost` and `TauriHost` in `apps/web` (the second is loaded only inside Tauri), `VsCodeHost` in the webview of `apps/vscode`, `MemoryHost` in `packages/editor` for tests. One set of contract tests runs against all of them and skips what `abilities` leaves out.

**A document the host owns** (#158) has a frame of its own in `packages/editor`: `SessionEditor` (`cx-session-editor`) stands where `Shell` would. It shows canvas, inspector, toolbar, problems and source panel of the one document of `Host.session`, without tabs, files, drafts, recovery and export menu, and without undo and redo, also in the source panel. Their keys and those of saving are not caught. A program chooses the frame; the `Shell` does not look for a session, so a program without one carries none of it.

The sync (`documents/session-sync.ts`) keeps to these rules, as a mistake damages the user's file:

- A text of the host that is older than, or as old as, the one known changes nothing.
- A newer text replaces the model. The selection stays as far as its elements exist. A change the host has not got by then is dropped and the user is told.
- A change is sent after a pause of 300 ms, one `edit` at a time, with the version it was made on. A modifier key sends it at once, so that the host has it before it saves or undoes, and so does losing the focus, as a webview is closed without notice.
- A refused edit is never sent again: the editor reads the document and takes it over.
- A text that cannot be read is shown as a finding with its line instead of the diagram, and nothing is sent until it can be read again.

### No branch on a concrete kind or shell

Checked by lint, with a probe file for each rule that proves that it fires:

- **`cartouche/no-concrete-kind`**: a small own plugin for oxlint. It reports the ids of the known kinds as text (`'class-diagram'`, `'sequence-diagram'`) outside `packages/uml`, `packages/editor/src/kinds/`, tests and the registration file of each program.
- **`no-restricted-imports`**: `packages/editor` imports `packages/uml` only below `src/kinds/`, and never `@tauri-apps/*`, the VS Code API or the browser host.

### Check against the saga features of Ariadne

| Feature | Where it attaches | Fits |
| :-- | :-- | :-- |
| Reading old files without `kind` | `claims`, and `notes` of `parse` for what was converted | yes |
| Layout without stored positions | `layout`, as in sequence diagrams | yes |
| Import from C# (tree-sitter, loaded late) | `importers`; asynchronous, several files | yes |
| Generating C# (several files) | `exporters`; several files, `Host.exportFiles` | yes |
| Comparing with the C# code (drift) | a command of the kind; reads the source through a host extension | yes, with an extension |
| "Go to code" in VS Code | a command of the kind; the jump is a host extension that only `VsCodeHost` offers | yes, with an extension |
| Walkthrough and paths | `panels`, with a store in `providers`; the canvas of the kind highlights | yes |
| Live view of a running saga | `panels` and the canvas of the kind; the data comes from a service in `providers` | yes in the editor |
| Viewer that other apps embed | not covered: it is a component of its own, without the shell | yes, ADR 0005 |

The embeddable viewer uses only `DiagramKind.svg` and `layout` and needs no contract of the shell. Cartouche offers one after 1.0 ([ADR 0005](0005-embeddable-viewer-and-json.md)).

This table is an argument on paper. #19 checked the framework-free part with the real saga core: `testdata/saga-kind/` holds a copy of it and an adapter that registers it as a `DiagramKind`, and `packages/format/src/saga-kind.spec.ts` opens, checks, writes and draws a saga through the registry. It fails, or no longer type-checks, when the contract cannot carry sagas any more.

Gaps found there, and closed in the contract:

| Gap | Change |
| :-- | :-- |
| The name of a saga is optional, and an exporter only got the model: it could not name its files. | `Exporter.export(model, { baseName })` |
| Several SVGs inline on one page, as in the Markdown preview, clash in their ids; Ariadne has a prefix for that. | `SvgOptions.idPrefix` |
| What an element id is was not said, and whether a kind has to draw a dark theme. | the two rules above |

Enough as it was: the model `T` may carry more than the diagram (the saga adapter remembers whether the file had `kind`, ADR 0002, rule 6); errors that only know a place in the text use `range`; transitions without a box of their own get the rectangle around their route.

Left to a saga kind that ships: Ariadne ignores unknown fields, against rule 13 of ADR 0002, and lets a state and a transition share an id, although element ids are one name space; it has to refuse or convert both.

## Consequences

- A new kind is one package, one folder below `src/kinds/` and one line in the registration of each program.
- The shell cannot offer something special for one kind, however small. The kind has to do it through `panels` or `commands`.
- `T` is unknown to the shell, so the registry needs one place where the type is given up. That place is in `packages/format` and tested.
- The own lint plugin is code to maintain.
- Host extensions could become a way around the contract. An extension needed by two kinds becomes part of `Host`.

## Alternatives

- **A branch per kind in the shell.** Less to write for two kinds; every further kind would touch every part of the shell. This is what makes the change hard in Ariadne.
- **One general graph model for all kinds.** One canvas and one inspector for everything, but a sequence diagram is not a graph of boxes, and rules such as "inheritance has no cycle" would have no home.
- **Plugins loaded at run time.** Nobody has asked for kinds from others; it would make the contract public and bring questions of trust.
- **A `Host` with optional methods instead of `abilities`.** Shorter, but the shell could not tell "never" from "not yet known", and tests could not read what a host promises.
- **Only `DiagramKind`, with each shell writing its own file handling.** Three times the code where a mistake loses files.

## Amendment: JSON for exchange (ADR 0005, after 1.0)

The two contracts keep their members. What changes is what goes through them:

- `filePatterns` of a kind also name `*.uml.json`, so that open dialogs offer the copies. A new document and "save as" still suggest `*.uml.yaml`.
- `serialize` stays YAML. The JSON copy is an `Exporter` of each kind.
- A document opened from a file named `*.json` is never saved into that file: the shell treats its `FileRef` like a read-only one and saves with `saveAs`.
