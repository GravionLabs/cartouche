/**
 * The contract between the editor and what it runs in (ADR 0003): files, menus and everything else the surroundings
 * offer. The editor knows no concrete host.
 *
 * What a host cannot do is answered in three ways: it never can, then the ability is missing from `abilities` and a
 * call anyway fails with {@link HostUnsupportedError}; the user cancelled, then the answer is `null` (or `false`); it
 * failed this time, then the call fails with a {@link HostError}.
 */

/**
 * Every ability a host can offer:
 *
 * - `files`: `open`, `saveAs`, `exportFiles`
 * - `save-in-place`: `save`
 * - `watch`: `watch`, `read`
 * - `recent-files`: `recentFiles`, `openRecent`
 * - `folders`: `openFolder`, `lastFolder`, `listFolder`, `openEntry`, `createFile`
 * - `folder-edit`: `renameFile`, `deleteFile`; offered only together with `folders`
 * - `linked-files`: `openLinked`
 * - `drafts`: `drafts`
 * - `file-session`: `fileSession`; the host can open the files of an earlier run again
 * - `clipboard-image`: `copy` with an image (text can always be copied)
 * - `native-menu`: `setCommands`
 * - `print`: `print`
 * - `open-requests`: `onOpenRequest`
 * - `document-session`: `session`; the host owns the document
 */
export const HOST_ABILITIES = [
  'files',
  'save-in-place',
  'watch',
  'recent-files',
  'folders',
  'folder-edit',
  'linked-files',
  'drafts',
  'file-session',
  'clipboard-image',
  'native-menu',
  'print',
  'open-requests',
  'document-session',
] as const;

export type HostAbility = (typeof HOST_ABILITIES)[number];

export type HostErrorCode = 'denied' | 'not-found' | 'changed-on-disk' | 'no-space' | 'other';

/** It failed this time. */
export class HostError extends Error {
  override readonly name = 'HostError';

  constructor(
    readonly code: HostErrorCode,
    message: string = code,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The host never can: the ability is missing from `abilities`. */
export class HostUnsupportedError extends Error {
  override readonly name = 'HostUnsupportedError';

  constructor(readonly ability: HostAbility) {
    super(`The host does not offer "${ability}".`);
  }
}

/**
 * A file the user opened or saved. It is opaque: only the host that made it can use it, and it remembers the state of
 * the file when it was read or written.
 */
export interface FileRef {
  readonly name: string;
  /**
   * Where the file is, such as `~/shop/model.uml.yaml`. For display only: nothing is opened by it. Left out by a host
   * that does not say.
   */
  readonly location?: string;
  /** Set when this file cannot be written in place; it is then saved with `saveAs`. */
  readonly readOnly?: boolean;
  /**
   * Equal for two refs of the same file, so that a file that is open already is not opened again. Left out by a host
   * that cannot tell.
   */
  readonly key?: string;
}

export interface SaveOptions {
  /** Write although the file has changed since `ref`: the user was asked and agreed. */
  readonly overwrite?: boolean;
}

export interface OpenedFile {
  readonly ref: FileRef;
  readonly content: string;
}

export interface FileFilter {
  /** Shown in the dialog. */
  readonly description: string;
  /** As `DiagramKind.filePatterns`, e.g. `*.uml.yaml`. */
  readonly patterns: readonly string[];
}

export interface OpenOptions {
  readonly filters: readonly FileFilter[];
  readonly multiple?: boolean;
  /** Hears of each picked file that could not be read; its message names the file and the reason. */
  readonly failed?: (error: HostError) => void;
}

/** A generated file, e.g. an export. */
export interface OutputFile {
  readonly name: string;
  readonly mediaType: string;
  readonly content: string | Uint8Array;
}

export interface RecentFile {
  readonly id: string;
  readonly name: string;
}

/** A folder, opaque: only the host that made it can use it. */
export interface FolderRef {
  readonly name: string;
}

export interface FileEntry {
  readonly kind: 'file';
  readonly name: string;
  /** Equal to `FileRef.key` of this file once it is open, and the same in the next listing. */
  readonly key: string;
}

export interface FolderEntry extends FolderRef {
  readonly kind: 'folder';
  /** The same in the next listing. */
  readonly key: string;
  readonly entries: readonly (FolderEntry | FileEntry)[];
  /** It could not be read; `entries` is then empty. */
  readonly unreadable?: boolean;
}

export interface FolderListing {
  readonly root: FolderEntry;
  /** Present when entries are left out; holds the limits that were reached. */
  readonly cut?: { readonly depth?: number; readonly entries?: number };
}

/** The unsaved state of one document. */
export interface Draft {
  readonly id: string;
  readonly name: string;
  readonly content: string;
  /** ISO 8601. */
  readonly savedAt: string;
  /** Sorts the drafts as their documents were opened. */
  readonly order?: number;
  /** When its document was last in front; the greatest was in front last. */
  readonly shownAt?: number;
  /** The name of the file the document had. */
  readonly file?: string;
  /**
   * The token of that file, as `FileSessionStorage.token` gives it, to bind the document to it
   * again. Only a host with the ability `file-session` has one; present exactly with `base`.
   */
  readonly token?: string;
  /** The text of the file as it was when the draft was last based on it. */
  readonly base?: string;
}

/** A stored draft that cannot be read; it can still be removed by its id. */
export interface UnreadableDraft {
  readonly id: string;
  /** Why it cannot be read. */
  readonly error: string;
  /** The name of the document, if that much can be read. */
  readonly name?: string;
  /** What is stored, to rescue the work from. */
  readonly content?: string;
}

export type StoredDraft = Draft | UnreadableDraft;

export interface DraftStorage {
  /** Every draft; one that cannot be read is listed as such and does not fail the others. */
  list(): Promise<readonly StoredDraft[]>;
  /** Replaces the draft with the same id. */
  write(draft: Draft): Promise<void>;
  remove(id: string): Promise<void>;
  /**
   * Takes the draft for this window, until `release` or until the window is closed or has crashed.
   * `false`: another window has it, which is then the only one to open, change or remove it.
   */
  claim(id: string): Promise<boolean>;
  release(id: string): void;
}

/** A file tab of the session, named by the token of its file. */
export interface SessionFile {
  readonly token: string;
  /** The id of the draft that holds what was not saved in the file. */
  readonly draft?: string;
}

/** The file tabs as they were stored last. */
export interface StoredFileSession {
  /** In the order of the tabs; `name` is that of the file. */
  readonly files: readonly (SessionFile & { readonly name: string })[];
  /** The token of the file that was in front. */
  readonly active: string | null;
}

/**
 * The file tabs that are open again at the next start. A token opens its file in a later run, and
 * only a file the user chose has one.
 */
export interface FileSessionStorage {
  token(ref: FileRef): Promise<string>;
  /** As the earlier run has stored it; empty when there is none or it is damaged. */
  read(): Promise<StoredFileSession>;
  /** Replaces what is stored, in one step; fails with `denied` for a token it has not given. */
  write(files: readonly SessionFile[], active: string | null): Promise<void>;
  /** The file as it is now; fails with `not-found` if it is gone, `denied` for an unknown token. */
  open(token: string): Promise<OpenedFile>;
}

export interface Question {
  readonly title: string;
  readonly message: string;
  readonly answers: readonly { readonly id: string; readonly label: string }[];
}

export interface ClipboardContent {
  readonly text?: string;
  /**
   * A PNG; needs the ability `clipboard-image`. It may still be on its way: a browser lets a page
   * write only within the click, so the caller calls `copy` there, before the picture is drawn. When
   * the promise fails, `copy` fails with its error.
   */
  readonly image?: Uint8Array | Promise<Uint8Array>;
}

/** The id of the element that `Host.print` puts into the document; `PrintPage.css` names it. */
export const PRINT_PAGE_ID = 'cx-print-page';

/** A drawing and how it lies on paper, as `Host.print` takes it. */
export interface PrintPage {
  /** A standalone SVG. */
  readonly svg: string;
  /** The style sheet of the page, for print only. */
  readonly css: string;
}

/** The part of the menu a command belongs to; `Recent` are the files to open again. */
export type MenuGroup = 'File' | 'Recent' | 'Edit' | 'View' | 'Documents' | 'Help';

export interface MenuCommand {
  readonly id: string;
  readonly label: string;
  readonly group: MenuGroup;
  /** As a `Shortcut` has its keys, e.g. `Mod+Shift+S`. The page listens for it too; it runs once. */
  readonly shortcut?: string;
  readonly enabled?: boolean;
  run(): void;
}

export interface SessionDocument {
  readonly text: string;
  readonly version: number;
  /** Set when the document cannot be written: the editor only shows it and sends no edit. */
  readonly readOnly?: boolean;
  /** The file of the document, for `openLinked`; left out when it was never saved. */
  readonly file?: FileRef;
}

/** A document the host owns: undo, saving and the unsaved state belong to the host. */
export interface DocumentSession {
  read(): Promise<SessionDocument>;
  /** Reports changes that did not come from `edit`; returns how to stop. */
  onChange(changed: (document: SessionDocument) => void): () => void;
  /**
   * Replaces the text, made on `version`; resolves to the new document. Fails with `changed-on-disk` if the document
   * has another version by now.
   */
  edit(text: string, version: number): Promise<SessionDocument>;
  /**
   * For a host that may close the editor without notice: the text the document is to have if that
   * happens now, made on `version`, such as with what is typed and not committed yet. `null` when
   * the edits sent say it all.
   */
  draft?(text: string | null, version: number): void;
}

/** Names something only some hosts offer, typed by what it gives. */
export class HostExtensionToken<X> {
  /** Carries the type only. */
  declare protected readonly type?: X;

  constructor(readonly description: string) {}
}

export interface Host {
  readonly abilities: ReadonlySet<HostAbility>;

  /**
   * Lets the user pick files; `null` when cancelled. Resolves to the files that could be read; each
   * other one goes to `options.failed`.
   */
  open(options: OpenOptions): Promise<readonly OpenedFile[] | null>;
  /**
   * Writes in place and resolves to the new ref, only after the file is written. Fails with `changed-on-disk` if the
   * file has changed since `ref`, unless `options.overwrite` is set.
   */
  save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef>;
  /** Asks where to save; `null` when cancelled. */
  saveAs(suggestedName: string, content: string): Promise<FileRef | null>;
  /** Saves generated files, asking where; `false` when cancelled. */
  exportFiles(files: readonly OutputFile[]): Promise<boolean>;
  /**
   * Calls `changed` when others change or remove the file; what the host writes itself is no such
   * change. Returns how to stop.
   */
  watch(ref: FileRef, changed: () => void): () => void;
  /** The file of `ref` as it is now, with a new ref; fails with `not-found` if it is gone. */
  read(ref: FileRef): Promise<OpenedFile>;
  /**
   * Files the surroundings ask to open (file manager, second start, drag and drop); `failed` hears of one that could
   * not be read. Returns how to stop.
   */
  onOpenRequest(open: (file: OpenedFile) => void, failed?: (error: HostError) => void): () => void;

  /**
   * The files the user opened or saved before, the newest first, at most ten. `openRecent` opens only these; one that
   * is gone fails with `not-found` and is taken off the list.
   */
  recentFiles(): Promise<readonly RecentFile[]>;
  openRecent(file: RecentFile): Promise<OpenedFile | null>;

  /** Lets the user pick a folder; `null` when cancelled. */
  openFolder(): Promise<FolderRef | null>;
  /** The folder picked last, also before a restart; `null` when none is kept or it is gone. */
  lastFolder(): Promise<FolderRef | null>;
  /**
   * The files below the folder that match `patterns` (as `DiagramKind.filePatterns`, without regard to case) and the
   * folders that hold one. Hidden files and folders and folders named `node_modules` or `target` are left out, and no
   * symbolic link is followed. A listing that reached a limit says so in `cut`; one that fails is an error or has the
   * folders that could not be read marked, never silently short.
   */
  listFolder(folder: FolderRef, patterns: readonly string[]): Promise<FolderListing>;
  /** Opens a listed file; it is a recent file like any other. */
  openEntry(file: FileEntry): Promise<OpenedFile>;
  /**
   * Makes the file `name` with `content` in the folder and opens it; it is a recent file like any
   * other. `name` is a plain file name that does not start with a dot and ends as one of the
   * `patterns` does, and no JSON file. No file is replaced: a name that is refused or taken is a
   * {@link HostError} whose message says why.
   */
  createFile(
    folder: FolderRef,
    name: string,
    content: string,
    patterns: readonly string[],
  ): Promise<OpenedFile>;
  /**
   * Gives a listed file another name, which keeps the ending and is checked as that of
   * `createFile`; only the case of letters may differ. With `open`, the ref of its tab, resolves to
   * the ref of the file under the new name, which remembers the state of the file that `open`
   * remembered; else to `null`.
   */
  renameFile(
    file: FileEntry,
    name: string,
    patterns: readonly string[],
    open?: FileRef,
  ): Promise<FileRef | null>;
  /**
   * Moves a listed file to the trash of the system; there is no permanent delete. It is no longer a
   * recent file, and `watch` need not report it. One the system refuses to move stays, and the call
   * fails with a {@link HostError} whose message says why.
   */
  deleteFile(file: FileEntry): Promise<void>;
  /**
   * Opens the file that a document names, once the user asked for it (ADR 1017); it is a recent file
   * like any other. `path` is relative to the folder of `open`, the file that holds it, and goes to
   * the host as it is written there. Resolves to `null` where the host shows the file itself.
   *
   * The file has to be inside the opened folder that holds `open`, else in the folder of `open` or
   * below it, also after links are followed, and match one of the `patterns` (as
   * `DiagramKind.filePatterns`, without regard to case). Anything else, an empty path and one that is
   * not relative fail with `denied`, whether the file exists or not, and a file that is missing with
   * `not-found`. The message says why and names no path outside that reach.
   */
  openLinked(open: FileRef, path: string, patterns: readonly string[]): Promise<OpenedFile | null>;
  /** Present exactly with the ability `drafts`. */
  readonly drafts?: DraftStorage;
  /** Present exactly with the ability `file-session`. */
  readonly fileSession?: FileSessionStorage;

  /** Resolves to the id of the chosen answer, or `null` when cancelled. */
  confirm(question: Question): Promise<string | null>;
  copy(content: ClipboardContent): Promise<void>;
  /**
   * Opens the print dialog of the surroundings for the page alone; needs the ability `print`.
   * Resolves once the dialog is asked for, which says nothing about what the user did in it.
   */
  print(page: PrintPage): Promise<void>;
  setCommands(commands: readonly MenuCommand[]): void;

  /** Present exactly with the ability `document-session`. */
  readonly session?: DocumentSession;
  extension<X>(token: HostExtensionToken<X>): X | undefined;
}
