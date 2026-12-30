import { isRelativePath } from '@gravionlabs/cartouche-format/relative-path';
import {
  HOST_ABILITIES,
  HostError,
  HostUnsupportedError,
  type ClipboardContent,
  type DocumentSession,
  type DraftStorage,
  type FileEntry,
  type FileRef,
  type FileSessionStorage,
  type FolderEntry,
  type FolderListing,
  type FolderRef,
  type Host,
  type HostAbility,
  type HostErrorCode,
  type HostExtensionToken,
  type MenuCommand,
  type OpenedFile,
  type OpenOptions,
  type OutputFile,
  type PrintPage,
  type Question,
  type RecentFile,
  type SaveOptions,
  type SessionDocument,
  type StoredDraft,
  type StoredFileSession,
} from './host';
import { fileEnding, fileNameProblem } from './file-name';

class MemoryFileRef implements FileRef {
  constructor(
    /** Where the file is; `/` separates folders. */
    readonly path: string,
    /** The revision of the file when it was read or written. */
    readonly revision: number,
  ) {}

  get name(): string {
    return baseName(this.path);
  }

  get key(): string {
    return this.path;
  }
}

class MemoryFolderRef implements FolderRef {
  constructor(readonly path: string) {}

  get name(): string {
    return baseName(this.path);
  }
}

/** A ref that another host made names a file by its name only. */
function pathOf(ref: FileRef): string {
  return ref instanceof MemoryFileRef ? ref.path : ref.name;
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * The file that `path` names in the file `from`. It cannot leave the folders of `opened` that hold
 * `from`, or the folder of `from` when none does; there are no links in memory.
 */
function linkedPath(from: string, path: string, opened: readonly string[]): string {
  if (path === '') throw new HostError('denied', 'The path is empty.');
  if (!isRelativePath(path)) throw new HostError('denied', 'The path is not relative.');
  const parts = from.split('/').slice(0, -1);
  const holding = opened.filter((folder) => from.startsWith(`${folder}/`));
  const reach = holding.length > 0 ? holding : [parts.join('/')];
  const reached = (folder: string) =>
    reach.some((top) => top === '' || `${folder}/`.startsWith(`${top}/`));
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') parts.push(part);
    else if (parts.pop() === undefined || !reached(parts.join('/'))) {
      throw new HostError('denied', 'The path leads out of the folder.');
    }
  }
  return parts.join('/');
}

/** As the desktop app has them. */
const LIMITS = { depth: 8, entries: 5000 };

/** The folders of the test's disk, shared by the windows as its drafts are. */
interface Folders {
  readonly all: Set<string>;
  last: string | undefined;
}

export interface MemoryHostOptions {
  /** Default: all but `document-session`. */
  readonly abilities?: Iterable<HostAbility>;
  readonly files?: Readonly<Record<string, string>>;
  /** Where a listing is cut; default: 8 levels of folders and 5,000 entries. */
  readonly folderLimits?: { readonly depth?: number; readonly entries?: number };
  /** The text of the document of the session. */
  readonly document?: string;
  /**
   * As another window of the same program, or its next run: the storage of the drafts and of the
   * file session is that of this host.
   */
  readonly windowOf?: MemoryHost;
}

/**
 * A {@link Host} for tests: files live in memory, and the test plays the user and the other programs. What the test
 * arranges for "the next" dialog or write is used up by it. A dialog nothing was arranged for behaves as follows:
 * open, open folder and confirm are cancelled, save as and export take the suggested names.
 *
 * A file named `a/b.uml.yaml` is `b.uml.yaml` in the folder `a`.
 */
export class MemoryHost implements Host {
  readonly abilities: ReadonlySet<HostAbility>;
  readonly drafts?: DraftStorage;
  readonly fileSession?: FileSessionStorage;
  readonly session?: DocumentSession;

  /** What the editor handed to the host, to assert on. */
  readonly exported: OutputFile[] = [];
  readonly questions: Question[] = [];
  /** The paths of the files moved to the trash. */
  readonly trashed: string[] = [];
  clipboard: ClipboardContent | undefined;
  commands: readonly MenuCommand[] = [];

  private readonly storedDrafts: Map<string, StoredDraft>;
  /** Which window has which draft, shared by the windows. */
  private readonly claimedDrafts: Map<string, MemoryHost>;
  private draftFailure: HostErrorCode | undefined;
  /** The file session and the paths that have a token, shared by the runs. */
  private readonly storedSession: { current: StoredFileSession; readonly known: Set<string> };
  private readonly files = new Map<string, { content: string; revision: number }>();
  private revision = 0;
  private readonly recent: string[] = [];
  private readonly folders: Folders;
  private readonly folderLimits: { readonly depth: number; readonly entries: number };
  private pickedFolder: string | undefined;
  private readonly watchers = new Set<{ name: string; changed: () => void }>();
  private readonly openRequests = new Set<(file: OpenedFile) => void>();
  private readonly sessionListeners = new Set<(document: SessionDocument) => void>();
  private readonly extensions = new Map<HostExtensionToken<unknown>, unknown>();
  private document: SessionDocument;

  private picked: readonly string[] | undefined;
  private saveName: string | undefined;
  private cancelled = false;
  private answer: string | undefined;
  private writeFailure: HostErrorCode | undefined;

  constructor(options: MemoryHostOptions = {}) {
    this.abilities = new Set(
      options.abilities ?? HOST_ABILITIES.filter((ability) => ability !== 'document-session'),
    );
    for (const [name, content] of Object.entries(options.files ?? {})) {
      this.store(name, content);
    }
    this.document = { text: options.document ?? '', version: 1 };
    this.storedSession = options.windowOf?.storedSession ?? {
      current: { files: [], active: null },
      known: new Set(),
    };
    this.folders = options.windowOf?.folders ?? { all: new Set(), last: undefined };
    this.folderLimits = { ...LIMITS, ...options.folderLimits };
    this.storedDrafts = options.windowOf?.storedDrafts ?? new Map();
    this.claimedDrafts = options.windowOf?.claimedDrafts ?? new Map();
    if (this.abilities.has('drafts')) this.drafts = this.createDrafts();
    if (this.abilities.has('file-session')) this.fileSession = this.createFileSession();
    if (this.abilities.has('document-session')) this.session = this.createSession();
  }

  // The test as the other programs.

  readFile(name: string): string | undefined {
    return this.files.get(name)?.content;
  }

  /** Changes or creates a file behind the editor's back. */
  writeFile(name: string, content: string): void {
    this.store(name, content);
    this.notify(name);
  }

  removeFile(name: string): void {
    if (this.files.delete(name)) this.notify(name);
  }

  /** Removes a folder with what is in it. */
  removeFolder(path: string): void {
    for (const folder of this.folders.all) {
      if (folder === path || folder.startsWith(`${path}/`)) this.folders.all.delete(folder);
    }
    for (const file of this.files.keys()) {
      if (file.startsWith(`${path}/`)) this.removeFile(file);
    }
  }

  /** As a file manager or a second start would. */
  requestOpen(name: string): void {
    const file = this.readNow(name);
    for (const open of this.openRequests) open(file);
  }

  /** Changes the document of the session, as another editor would. */
  changeDocument(text: string): void {
    this.document = { text, version: this.document.version + 1 };
    for (const changed of this.sessionListeners) changed(this.document);
  }

  provideExtension<X>(token: HostExtensionToken<X>, value: X): void {
    this.extensions.set(token, value);
  }

  /** Puts a draft that cannot be read into the storage. */
  breakDraft(id: string, error = 'The draft is damaged.'): void {
    this.storedDrafts.set(id, { id, error });
  }

  /** Closes the window, or crashes it: its drafts are free for others. */
  closeWindow(): void {
    for (const [id, window] of this.claimedDrafts) {
      if (window === this) this.claimedDrafts.delete(id);
    }
  }

  // The test as the user and the disk.

  /** What the user picks in the next open dialog. */
  pickNext(...names: string[]): void {
    this.picked = names;
  }

  /** The folder the user picks in the next folder dialog. */
  pickNextFolder(path: string): void {
    this.pickedFolder = path;
  }

  /** The name the user gives in the next save dialog. */
  saveNextAs(name: string): void {
    this.saveName = name;
  }

  /** The user cancels the next dialog. */
  cancelNextDialog(): void {
    this.cancelled = true;
  }

  /** The id the user chooses in the next question. */
  answerNext(id: string): void {
    this.answer = id;
  }

  failNextWrite(code: HostErrorCode = 'other'): void {
    this.writeFailure = code;
  }

  failNextDraftWrite(code: HostErrorCode = 'no-space'): void {
    this.draftFailure = code;
  }

  // The host.

  async open(options: OpenOptions): Promise<readonly OpenedFile[] | null> {
    this.require('files');
    const picked = this.picked;
    this.picked = undefined;
    if (this.takeCancel() || !picked?.length) return null;
    const opened: OpenedFile[] = [];
    for (const name of picked.slice(0, options.multiple ? undefined : 1)) {
      try {
        opened.push(this.readNow(name));
      } catch (error) {
        options.failed?.(error as HostError);
      }
    }
    for (const file of opened) this.remember(pathOf(file.ref));
    return opened;
  }

  async save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef> {
    this.require('save-in-place');
    const path = pathOf(ref);
    const current = this.files.get(path);
    if (!current) throw new HostError('not-found', `${ref.name} does not exist.`);
    const stale = !(ref instanceof MemoryFileRef) || ref.revision !== current.revision;
    if (stale && !options?.overwrite) {
      throw new HostError('changed-on-disk', `${ref.name} changed on disk.`);
    }
    this.failIfArranged();
    return this.store(path, content);
  }

  async saveAs(suggestedName: string, content: string): Promise<FileRef | null> {
    this.require('files');
    const name = this.saveName ?? suggestedName;
    this.saveName = undefined;
    if (this.takeCancel()) return null;
    this.failIfArranged();
    const ref = this.store(name, content);
    this.remember(name);
    return ref;
  }

  async exportFiles(files: readonly OutputFile[]): Promise<boolean> {
    this.require('files');
    if (this.takeCancel()) return false;
    this.failIfArranged();
    this.exported.push(...files);
    return true;
  }

  watch(ref: FileRef, changed: () => void): () => void {
    this.require('watch');
    const watcher = { name: pathOf(ref), changed };
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  }

  async read(ref: FileRef): Promise<OpenedFile> {
    this.require('watch');
    return this.readNow(pathOf(ref));
  }

  onOpenRequest(open: (file: OpenedFile) => void): () => void {
    this.require('open-requests');
    this.openRequests.add(open);
    return () => void this.openRequests.delete(open);
  }

  async recentFiles(): Promise<readonly RecentFile[]> {
    this.require('recent-files');
    return this.recent.map((path) => ({ id: path, name: baseName(path) }));
  }

  async openRecent(file: RecentFile): Promise<OpenedFile | null> {
    this.require('recent-files');
    if (!this.recent.includes(file.id)) {
      throw new HostError('denied', `${file.name} is not a recent file.`);
    }
    if (!this.files.has(file.id)) this.recent.splice(this.recent.indexOf(file.id), 1);
    const opened = this.readNow(file.id);
    this.remember(file.id);
    return opened;
  }

  async openFolder(): Promise<FolderRef | null> {
    this.require('folders');
    const picked = this.pickedFolder;
    this.pickedFolder = undefined;
    if (this.takeCancel() || picked === undefined) return null;
    this.folders.all.add(picked);
    this.folders.last = picked;
    return new MemoryFolderRef(picked);
  }

  async lastFolder(): Promise<FolderRef | null> {
    this.require('folders');
    const { last } = this.folders;
    if (last === undefined) return null;
    if (this.folders.all.has(last)) return new MemoryFolderRef(last);
    this.folders.last = undefined;
    return null;
  }

  async listFolder(folder: FolderRef, patterns: readonly string[]): Promise<FolderListing> {
    this.require('folders');
    const path = folder instanceof MemoryFolderRef || isListed(folder) ? folderPath(folder) : null;
    if (path === null) throw new HostError('denied', `${folder.name} was not opened.`);
    const below = [...this.files.keys()].filter((file) => file.startsWith(`${path}/`));
    if (!this.folders.all.has(path) && below.length === 0) {
      throw new HostError('not-found', `${folder.name} does not exist.`);
    }
    const endings = patterns.map((pattern) => pattern.replace(/^\*/, '').toLowerCase());
    const cut: { depth?: number; entries?: number } = {};
    const root = emptyFolder(path);
    const folders = new Map([[path, root]]);
    let listed = 0;
    // Level by level, so that a cut listing holds what is nearest.
    const files = below
      .map((file) => ({ file, parts: file.slice(path.length + 1).split('/') }))
      .filter(({ parts }) => {
        const name = parts.at(-1)!.toLowerCase();
        const skipped = parts.some(
          (part, at) =>
            part.startsWith('.') ||
            (at < parts.length - 1 && (part === 'node_modules' || part === 'target')),
        );
        return !skipped && endings.some((ending) => name.endsWith(ending));
      })
      .sort((a, b) => a.parts.length - b.parts.length || a.file.localeCompare(b.file));
    for (const { file, parts } of files) {
      if (parts.length - 1 > this.folderLimits.depth) {
        cut.depth = this.folderLimits.depth;
        continue;
      }
      const between = parts
        .slice(0, -1)
        .map((_, at) => `${path}/${parts.slice(0, at + 1).join('/')}`);
      const added = 1 + between.filter((each) => !folders.has(each)).length;
      if (listed + added > this.folderLimits.entries) {
        cut.entries = this.folderLimits.entries;
        break;
      }
      listed += added;
      let parent = root;
      for (const each of between) {
        let next = folders.get(each);
        if (!next) {
          next = emptyFolder(each);
          folders.set(each, next);
          parent.entries.push(next);
        }
        parent = next;
      }
      parent.entries.push({ kind: 'file', name: parts.at(-1)!, key: file });
    }
    for (const { entries } of folders.values()) entries.sort(foldersFirst);
    return cut.depth === undefined && cut.entries === undefined ? { root } : { root, cut };
  }

  async openEntry(file: FileEntry): Promise<OpenedFile> {
    this.require('folders');
    const inFolder = [...this.folders.all].some((folder) => file.key.startsWith(`${folder}/`));
    if (!inFolder) throw new HostError('denied', `${file.name} is not in an opened folder.`);
    const opened = this.readNow(file.key);
    this.remember(file.key);
    return opened;
  }

  async createFile(
    folder: FolderRef,
    name: string,
    content: string,
    patterns: readonly string[],
  ): Promise<OpenedFile> {
    this.require('folders');
    const listed = folder instanceof MemoryFolderRef || isListed(folder);
    if (!listed) throw new HostError('denied', `${folder.name} was not opened.`);
    const path = `${folderPath(folder)}/${name}`;
    this.checkNewName(name, fileEnding(name, patterns));
    if (this.files.has(path)) throw new HostError('other', `${name} exists already.`);
    this.failIfArranged();
    this.store(path, content);
    this.remember(path);
    return this.readNow(path);
  }

  async renameFile(
    file: FileEntry,
    name: string,
    patterns: readonly string[],
    open?: FileRef,
  ): Promise<FileRef | null> {
    this.require('folder-edit');
    const from = file.key;
    const inFolder = [...this.folders.all].some((folder) => from.startsWith(`${folder}/`));
    if (!inFolder) throw new HostError('denied', `${file.name} is not in an opened folder.`);
    const old = this.files.get(from);
    if (!old) throw new HostError('not-found', `${file.name} does not exist.`);
    const ending = fileEnding(baseName(from), patterns);
    this.checkNewName(name, ending);
    const to = `${from.slice(0, from.length - baseName(from).length)}${name}`;
    if (to !== from && this.files.has(to)) {
      throw new HostError('other', `${name} exists already.`);
    }
    this.failIfArranged();
    const revision = open instanceof MemoryFileRef ? open.revision : old.revision;
    if (to !== from) {
      this.files.delete(from);
      this.files.set(to, old);
      const at = this.recent.indexOf(from);
      if (at >= 0) this.recent[at] = to;
      // As on a disk: who watches the old name sees it gone.
      this.notify(from);
    }
    return open ? new MemoryFileRef(to, revision) : null;
  }

  /** `failNextWrite` stands for a system that refuses the move. */
  async deleteFile(file: FileEntry): Promise<void> {
    this.require('folder-edit');
    const path = file.key;
    const inFolder = [...this.folders.all].some((folder) => path.startsWith(`${folder}/`));
    if (!inFolder) throw new HostError('denied', `${file.name} is not in an opened folder.`);
    if (!this.files.has(path)) throw new HostError('not-found', `${file.name} does not exist.`);
    this.failIfArranged();
    // No watcher hears of it: a host need not report what it does itself.
    this.files.delete(path);
    this.trashed.push(path);
    const at = this.recent.indexOf(path);
    if (at >= 0) this.recent.splice(at, 1);
  }

  async openLinked(
    open: FileRef,
    path: string,
    patterns: readonly string[],
  ): Promise<OpenedFile | null> {
    this.require('linked-files');
    const linked = linkedPath(pathOf(open), path, [...this.folders.all]);
    if (fileEnding(baseName(linked), patterns) === '') {
      throw new HostError('denied', 'The file does not have the ending of a diagram.');
    }
    const opened = this.readNow(linked);
    this.remember(linked);
    return opened;
  }

  async confirm(question: Question): Promise<string | null> {
    this.questions.push(question);
    const answer = this.answer;
    this.answer = undefined;
    return this.takeCancel() ? null : (answer ?? null);
  }

  /** Each page printed, the newest last. */
  readonly printed: PrintPage[] = [];

  async print(page: PrintPage): Promise<void> {
    this.require('print');
    this.printed.push(page);
  }

  async copy(content: ClipboardContent): Promise<void> {
    if (!content.image) {
      this.clipboard = content;
      return;
    }
    this.require('clipboard-image');
    this.clipboard = { ...content, image: await content.image };
  }

  setCommands(commands: readonly MenuCommand[]): void {
    this.require('native-menu');
    this.commands = commands;
  }

  extension<X>(token: HostExtensionToken<X>): X | undefined {
    return this.extensions.get(token) as X | undefined;
  }

  private require(ability: HostAbility): void {
    if (!this.abilities.has(ability)) throw new HostUnsupportedError(ability);
  }

  private takeCancel(): boolean {
    const cancelled = this.cancelled;
    this.cancelled = false;
    return cancelled;
  }

  private checkNewName(name: string, ending: string): void {
    const problem =
      fileNameProblem(name) ??
      (ending === '' ||
      name.length === ending.length ||
      !name.toLowerCase().endsWith(ending.toLowerCase())
        ? `"${name}" does not have the ending of the diagram.`
        : /\.json$/i.test(name)
          ? `${name} is a JSON file.`
          : null);
    if (problem) throw new HostError('denied', problem);
  }

  private failIfArranged(): void {
    const code = this.writeFailure;
    this.writeFailure = undefined;
    if (code) throw new HostError(code, `The write failed: ${code}.`);
  }

  private readNow(name: string): OpenedFile {
    const file = this.files.get(name);
    if (!file) throw new HostError('not-found', `${name} does not exist.`);
    return { ref: new MemoryFileRef(name, file.revision), content: file.content };
  }

  private store(name: string, content: string): FileRef {
    const revision = ++this.revision;
    this.files.set(name, { content, revision });
    return new MemoryFileRef(name, revision);
  }

  private remember(name: string): void {
    const at = this.recent.indexOf(name);
    if (at >= 0) this.recent.splice(at, 1);
    this.recent.unshift(name);
    this.recent.splice(10);
  }

  private notify(name: string): void {
    for (const watcher of this.watchers) if (watcher.name === name) watcher.changed();
  }

  private createDrafts(): DraftStorage {
    return {
      list: async () => [...this.storedDrafts.values()],
      write: async (draft) => {
        const code = this.draftFailure;
        this.draftFailure = undefined;
        if (code) throw new HostError(code, `The write failed: ${code}.`);
        this.storedDrafts.set(draft.id, draft);
      },
      remove: async (id) => void this.storedDrafts.delete(id),
      claim: async (id) => {
        const window = this.claimedDrafts.get(id) ?? this;
        this.claimedDrafts.set(id, window);
        return window === this;
      },
      release: (id) => {
        if (this.claimedDrafts.get(id) === this) this.claimedDrafts.delete(id);
      },
    };
  }

  private createFileSession(): FileSessionStorage {
    const stored = this.storedSession;
    const known = (token: string) => {
      if (!stored.known.has(token)) throw new HostError('denied', `${token} was not chosen.`);
    };
    return {
      token: async (ref) => {
        const path = pathOf(ref);
        stored.known.add(path);
        return path;
      },
      read: async () => stored.current,
      write: async (files, active) => {
        for (const { token } of files) known(token);
        stored.current = {
          files: files.map((file) => ({ ...file, name: baseName(file.token) })),
          active,
        };
      },
      open: async (token) => {
        known(token);
        return this.readNow(token);
      },
    };
  }

  private createSession(): DocumentSession {
    return {
      read: async () => this.document,
      onChange: (changed) => {
        this.sessionListeners.add(changed);
        return () => void this.sessionListeners.delete(changed);
      },
      edit: async (text, version) => {
        if (version !== this.document.version) {
          throw new HostError('changed-on-disk', 'The document changed.');
        }
        this.failIfArranged();
        this.document = { text, version: version + 1 };
        return this.document;
      },
    };
  }
}

interface ListedFolder extends FolderEntry {
  readonly entries: (FolderEntry | FileEntry)[];
}

function emptyFolder(path: string): ListedFolder {
  return { kind: 'folder', name: baseName(path), key: path, entries: [] };
}

function isListed(folder: FolderRef): folder is FolderEntry {
  return (folder as Partial<FolderEntry>).kind === 'folder';
}

function folderPath(folder: FolderRef): string {
  return folder instanceof MemoryFolderRef ? folder.path : (folder as FolderEntry).key;
}

function foldersFirst(a: FolderEntry | FileEntry, b: FolderEntry | FileEntry): number {
  return Number(a.kind === 'file') - Number(b.kind === 'file') || a.name.localeCompare(b.name);
}
