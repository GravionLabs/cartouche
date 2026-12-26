import {
  HOST_ABILITIES,
  HostError,
  HostUnsupportedError,
  type ClipboardContent,
  type DocumentSession,
  type DraftStorage,
  type FileRef,
  type FileSessionStorage,
  type Host,
  type HostAbility,
  type HostErrorCode,
  type HostExtensionToken,
  type MenuCommand,
  type OpenedFile,
  type OpenOptions,
  type OutputFile,
  type Question,
  type RecentFile,
  type SaveOptions,
  type SessionDocument,
  type StoredDraft,
  type StoredFileSession,
} from './host';

class MemoryFileRef implements FileRef {
  constructor(
    readonly name: string,
    /** The revision of the file when it was read or written. */
    readonly revision: number,
  ) {}

  get key(): string {
    return this.name;
  }
}

export interface MemoryHostOptions {
  /** Default: all but `document-session`. */
  readonly abilities?: Iterable<HostAbility>;
  readonly files?: Readonly<Record<string, string>>;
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
 * open and confirm are cancelled, save as and export take the suggested names.
 */
export class MemoryHost implements Host {
  readonly abilities: ReadonlySet<HostAbility>;
  readonly drafts?: DraftStorage;
  readonly fileSession?: FileSessionStorage;
  readonly session?: DocumentSession;

  /** What the editor handed to the host, to assert on. */
  readonly exported: OutputFile[] = [];
  readonly questions: Question[] = [];
  clipboard: ClipboardContent | undefined;
  commands: readonly MenuCommand[] = [];

  private readonly storedDrafts: Map<string, StoredDraft>;
  /** Which window has which draft, shared by the windows. */
  private readonly claimedDrafts: Map<string, MemoryHost>;
  private draftFailure: HostErrorCode | undefined;
  /** The file session and the names that have a token, shared by the runs. */
  private readonly storedSession: { current: StoredFileSession; readonly known: Set<string> };
  private readonly files = new Map<string, { content: string; revision: number }>();
  private revision = 0;
  private readonly recent: string[] = [];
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
    for (const file of opened) this.remember(file.ref.name);
    return opened;
  }

  async save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef> {
    this.require('save-in-place');
    const current = this.files.get(ref.name);
    if (!current) throw new HostError('not-found', `${ref.name} does not exist.`);
    const stale = !(ref instanceof MemoryFileRef) || ref.revision !== current.revision;
    if (stale && !options?.overwrite) {
      throw new HostError('changed-on-disk', `${ref.name} changed on disk.`);
    }
    this.failIfArranged();
    return this.store(ref.name, content);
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
    const watcher = { name: ref.name, changed };
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  }

  async read(ref: FileRef): Promise<OpenedFile> {
    this.require('watch');
    return this.readNow(ref.name);
  }

  onOpenRequest(open: (file: OpenedFile) => void): () => void {
    this.require('open-requests');
    this.openRequests.add(open);
    return () => void this.openRequests.delete(open);
  }

  async recentFiles(): Promise<readonly RecentFile[]> {
    this.require('recent-files');
    return this.recent.map((name) => ({ id: name, name }));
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

  async confirm(question: Question): Promise<string | null> {
    this.questions.push(question);
    const answer = this.answer;
    this.answer = undefined;
    return this.takeCancel() ? null : (answer ?? null);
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
        stored.known.add(ref.name);
        return ref.name;
      },
      read: async () => stored.current,
      write: async (files, active) => {
        for (const { token } of files) known(token);
        stored.current = {
          files: files.map((file) => ({ ...file, name: file.token })),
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
