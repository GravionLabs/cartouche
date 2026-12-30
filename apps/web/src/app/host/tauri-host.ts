import {
  type ClipboardContent,
  type DraftStorage,
  type FileEntry,
  type FileRef,
  type FileSessionStorage,
  type FolderEntry,
  type FolderListing,
  type FolderRef,
  type Host,
  type HostAbility,
  HostError,
  type HostErrorCode,
  type HostExtensionToken,
  type MenuCommand,
  type OpenedFile,
  type OpenOptions,
  type OutputFile,
  type PrintPage,
  printInDocument,
  type Question,
  type RecentFile,
  type SaveOptions,
} from '@gravionlabs/cartouche-editor';
import { APP_VERSION } from './app-version';
import type { BrowserHost } from './browser-host';
import type {
  DesktopCommands,
  DesktopEntry,
  DesktopFile,
  DesktopFolder,
  DesktopSaved,
} from './tauri-commands';

/** How often a watched file is looked at, in milliseconds. */
export const WATCH_PAUSE = 1000;

class TauriFileRef implements FileRef {
  constructor(
    readonly name: string,
    readonly id: number,
    /** The state of the file when it was read or written. */
    readonly stamp: string,
    readonly location: string,
    readonly readOnly = false,
  ) {}

  /** A file keeps its number for as long as the app runs. */
  get key(): string {
    return String(this.id);
  }
}

class TauriFolderRef implements FolderRef {
  constructor(
    readonly name: string,
    readonly id: number,
  ) {}
}

class TauriFolderEntry extends TauriFolderRef implements FolderEntry {
  readonly kind = 'folder';

  constructor(
    name: string,
    id: number,
    readonly entries: readonly (FolderEntry | FileEntry)[],
    readonly unreadable: boolean,
  ) {
    super(name, id);
  }

  get key(): string {
    return String(this.id);
  }
}

interface Listener {
  readonly open: (file: OpenedFile) => void;
  readonly failed?: (error: HostError) => void;
}

/**
 * The host of the desktop app. Files go through the commands of its Rust part; questions and drafts
 * are those of the web view, as in the browser.
 */
export class TauriHost implements Host {
  readonly abilities: ReadonlySet<HostAbility> = new Set<HostAbility>([
    'files',
    'save-in-place',
    'watch',
    'drafts',
    'file-session',
    'clipboard-image',
    'open-requests',
    'recent-files',
    'folders',
    'folder-edit',
    'linked-files',
    'native-menu',
    'print',
  ]);
  readonly drafts: DraftStorage;
  /** Kept by the Rust part, which alone knows the paths. */
  readonly fileSession: FileSessionStorage = {
    token: (ref) => this.call(this.commands.sessionToken((ref as TauriFileRef).id)),
    read: async () => {
      const { files, active } = await this.call(this.commands.readSession());
      // Rust has no `undefined`: a tab without a draft comes with `null`.
      return {
        files: files.map(({ draft, ...file }) => ({ ...file, ...(draft && { draft }) })),
        active,
      };
    },
    write: (files, active) => this.call(this.commands.writeSession(files, active)),
    open: async (token) => opened(await this.call(this.commands.openSessionFile(token))),
  };

  /** The stamps of the files written here, which are no changes by others. */
  private readonly written = new Map<number, string>();
  /** The files that are being written now, by the number of writes. */
  private readonly writing = new Map<number, number>();
  private readonly listeners = new Set<Listener>();
  private listening: Promise<void> | undefined;
  private menu = new Map<string, MenuCommand>();
  /** The menu as it was handed over last, so that it is only built anew when it differs. */
  private shown: string | undefined;
  private watchingMenu = false;
  private version: Promise<string> | undefined;

  constructor(
    private readonly commands: DesktopCommands,
    private readonly web: Pick<BrowserHost, 'drafts' | 'confirm'>,
    private readonly pause = WATCH_PAUSE,
    private readonly page: Document = document,
  ) {
    this.drafts = web.drafts;
  }

  async open({
    filters,
    multiple = false,
    failed,
  }: OpenOptions): Promise<readonly OpenedFile[] | null> {
    const files = await this.call(this.commands.openFiles(filters, multiple));
    if (!files) return null;
    return files.flatMap((file) => {
      if (!('code' in file)) return [opened(file)];
      failed?.(hostError(file));
      return [];
    });
  }

  async save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef> {
    const { id, stamp } = ref as TauriFileRef;
    this.writing.set(id, (this.writing.get(id) ?? 0) + 1);
    try {
      const expected = options?.overwrite ? null : stamp;
      return this.saved(await this.call(this.commands.saveFile(id, content, expected)));
    } finally {
      this.writing.set(id, this.writing.get(id)! - 1);
    }
  }

  async saveAs(suggestedName: string, content: string): Promise<FileRef | null> {
    const saved = await this.call(this.commands.saveFileAs(suggestedName, content));
    return saved && this.saved(saved);
  }

  async exportFiles(files: readonly OutputFile[]): Promise<boolean> {
    const encoder = new TextEncoder();
    return this.call(
      this.commands.exportFiles(
        files.map(({ name, content }) => ({
          name,
          content: Array.from(typeof content === 'string' ? encoder.encode(content) : content),
        })),
      ),
    );
  }

  /** The system is asked again and again: the files are few and small. */
  watch(ref: FileRef, changed: () => void): () => void {
    const { id, stamp } = ref as TauriFileRef;
    let seen: string | null = stamp;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      // A file that cannot be looked at now is looked at again later.
      const current = await this.commands.fileStamp(id).catch(() => undefined);
      if (stopped) return;
      // While it is written here, the new state is not yet known as our own.
      if (current !== undefined && current !== seen && !this.writing.get(id)) {
        seen = current;
        if (current !== this.written.get(id)) {
          this.written.delete(id);
          changed();
        }
      }
      if (!stopped) timer = setTimeout(look, this.pause);
    };
    timer = setTimeout(look, this.pause);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }

  async read(ref: FileRef): Promise<OpenedFile> {
    return opened(await this.call(this.commands.readFile((ref as TauriFileRef).id)));
  }

  /** Files the app was started with and files dropped on its window. */
  onOpenRequest(open: (file: OpenedFile) => void, failed?: (error: HostError) => void): () => void {
    const listener = { open, failed };
    this.listeners.add(listener);
    const report = (error: unknown) => failed?.(hostError(error));
    if (this.listening) void this.deliver().catch(report);
    else {
      this.listening = this.commands.watchOpenRequests(() => void this.deliver().catch(report));
      void this.listening.catch(report);
    }
    return () => void this.listeners.delete(listener);
  }

  confirm(question: Question): Promise<string | null> {
    return this.web.confirm(question);
  }

  async copy({ text, image }: ClipboardContent): Promise<void> {
    // A picture that cannot be made fails with its own error, not as one of the clipboard.
    if (image) await this.call(this.commands.copyImage(Array.from(await image)));
    else if (text !== undefined) await this.call(this.commands.copyText(text));
  }

  async recentFiles(): Promise<readonly RecentFile[]> {
    return this.call(this.commands.recentFiles());
  }

  async openRecent({ id }: RecentFile): Promise<OpenedFile> {
    return opened(await this.call(this.commands.openRecent(id)));
  }

  async openFolder(): Promise<FolderRef | null> {
    return folderRef(await this.call(this.commands.openFolder()));
  }

  async lastFolder(): Promise<FolderRef | null> {
    return folderRef(await this.call(this.commands.lastFolder()));
  }

  async listFolder(folder: FolderRef, patterns: readonly string[]): Promise<FolderListing> {
    const { id } = folder as TauriFolderRef;
    const { root, cut } = await this.call(this.commands.listFolder(id, patterns));
    const listing = { root: folderEntry(root) };
    return cut ? { ...listing, cut } : listing;
  }

  async openEntry({ key }: FileEntry): Promise<OpenedFile> {
    return opened(await this.call(this.commands.openEntry(Number(key))));
  }

  async createFile(
    folder: FolderRef,
    name: string,
    content: string,
    patterns: readonly string[],
  ): Promise<OpenedFile> {
    const { id } = folder as TauriFolderRef;
    return opened(await this.call(this.commands.createFile(id, name, content, patterns)));
  }

  /** The file keeps its number; its new ref keeps what the old one knew of its content. */
  async renameFile(
    { key }: FileEntry,
    name: string,
    patterns: readonly string[],
    open?: FileRef,
  ): Promise<FileRef | null> {
    const renamed = await this.call(this.commands.renameFile(Number(key), name, patterns));
    if (!open) return null;
    const { stamp, readOnly } = open as TauriFileRef;
    return new TauriFileRef(renamed.name, renamed.id, stamp, renamed.location, readOnly);
  }

  async deleteFile({ key }: FileEntry): Promise<void> {
    await this.call(this.commands.deleteFile(Number(key)));
  }

  /** The path goes on as it is: the Rust part alone knows the folders and checks it. */
  async openLinked(open: FileRef, path: string, patterns: readonly string[]): Promise<OpenedFile> {
    const { id } = open as TauriFileRef;
    return opened(await this.call(this.commands.openLinked(id, path, patterns)));
  }

  /** The dialog is shown by the Rust part: the web view of macOS has no `window.print()`. */
  async print(page: PrintPage): Promise<void> {
    await printInDocument(this.page, page, () => this.call(this.commands.print()));
  }

  setCommands(commands: readonly MenuCommand[]): void {
    this.menu = new Map(commands.map((command) => [command.id, command]));
    const report = (error: unknown) => console.error(error);
    if (!this.watchingMenu) {
      this.watchingMenu = true;
      void this.commands.watchMenu((id) => this.menu.get(id)?.run()).catch(report);
    }
    const items = commands.map(({ id, label, shortcut, enabled = true, group }) => ({
      id,
      label,
      shortcut,
      enabled,
      group,
    }));
    const next = JSON.stringify(items);
    if (next === this.shown) return;
    this.shown = next;
    void this.commands.setMenu(items).catch(report);
  }

  extension<X>(token: HostExtensionToken<X>): X | undefined {
    if (token !== APP_VERSION) return undefined;
    this.version ??= this.call(this.commands.appVersion());
    return this.version as X;
  }

  /** Takes the waiting files, but only while someone opens them. */
  private async deliver(): Promise<void> {
    if (this.listeners.size === 0) return;
    for (const file of await this.commands.takeOpenRequests()) {
      for (const { open, failed } of this.listeners) {
        if ('code' in file) failed?.(hostError(file));
        else open(opened(file));
      }
    }
  }

  private saved({ id, name, stamp, location }: DesktopSaved): FileRef {
    this.written.set(id, stamp);
    return new TauriFileRef(name, id, stamp, location);
  }

  private async call<T>(command: Promise<T>): Promise<T> {
    try {
      return await command;
    } catch (error) {
      throw hostError(error);
    }
  }
}

function opened({ id, name, content, stamp, location, readOnly }: DesktopFile): OpenedFile {
  return { ref: new TauriFileRef(name, id, stamp, location, readOnly), content };
}

function folderRef(folder: DesktopFolder | null): FolderRef | null {
  return folder && new TauriFolderRef(folder.name, folder.id);
}

function folderEntry({
  id,
  name,
  entries,
  unreadable,
}: Extract<DesktopEntry, { kind: 'folder' }>): FolderEntry {
  const below = entries.map((entry) =>
    entry.kind === 'folder'
      ? folderEntry(entry)
      : { kind: entry.kind, name: entry.name, key: String(entry.id) },
  );
  return new TauriFolderEntry(name, id, below, unreadable);
}

const CODES: readonly HostErrorCode[] = ['denied', 'not-found', 'changed-on-disk', 'no-space'];

/** A command fails with `{ code, message }`, Tauri itself with a text. */
function hostError(error: unknown): HostError {
  if (error instanceof HostError) return error;
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return new HostError(
    CODES.find((known) => known === code) ?? 'other',
    message ?? (typeof error === 'string' ? error : 'The file could not be accessed.'),
    { cause: error },
  );
}
