import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import {
  type ClipboardContent,
  type DraftStorage,
  type FileEntry,
  type FileRef,
  type FolderListing,
  type FolderRef,
  type Host,
  type HostAbility,
  HostError,
  type HostExtensionToken,
  HostUnsupportedError,
  type OpenedFile,
  type OpenOptions,
  type OutputFile,
  type Question,
  type SaveOptions,
  type StoredDraft,
} from '@gravionlabs/cartouche-editor';
import { BrowserFolders, type DirectoryPicker } from './browser-folders';
import { draftClaims } from './draft-claims';

interface Asked {
  readonly question: Question;
  readonly answer: (id: string | null) => void;
}

// The part of the File System Access API used here; TypeScript's DOM library does not have all of it.
interface Writable {
  write(data: string | Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

interface FileHandle {
  readonly kind?: 'file' | 'directory';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<Writable>;
  /** Whether both handles are of the same file or folder; the names alone do not tell. */
  isSameEntry(other: FileHandle): Promise<boolean>;
}

interface PickerType {
  readonly description: string;
  readonly accept: Record<string, readonly string[]>;
}

interface FileSystemAccess {
  showOpenFilePicker(options: {
    multiple?: boolean;
    types?: readonly PickerType[];
  }): Promise<FileHandle[]>;
  showSaveFilePicker(options: {
    suggestedName?: string;
    types?: readonly PickerType[];
  }): Promise<FileHandle>;
}

/** One watch of a file: what it has last seen there. */
interface Watching {
  readonly key: string;
  /** `null` once the file is gone. */
  seen: string | null;
}

type DroppedItem = DataTransferItem & {
  getAsFileSystemHandle?(): Promise<FileHandle | null>;
};

class BrowserFileRef implements FileRef {
  constructor(
    readonly name: string,
    /** Missing when the file came by upload or left by download. */
    readonly handle?: FileHandle,
    /** The text of the file when it was read or written, to notice other writers. */
    readonly content?: string,
    /** The same for all refs of one file; set together with the handle. */
    readonly key?: string,
  ) {}

  get readOnly(): boolean {
    return !this.handle;
  }
}

/**
 * The host of the web app. With the File System Access API it saves files in place and looks at an
 * open file when the window gets the focus; where that is missing, files are opened by upload and
 * saved by download. With `showDirectoryPicker` it offers folders too, which it forgets when the
 * page is left. Files dropped on the page are asked to be opened. Drafts are kept in the local
 * storage of the browser.
 */
@Injectable({ providedIn: 'root' })
export class BrowserHost implements Host {
  private readonly document = inject(DOCUMENT);
  private readonly fileSystem = fileSystemOf(this.document);
  private readonly folders = foldersOf(this.fileSystem);
  readonly abilities: ReadonlySet<HostAbility> = new Set<HostAbility>([
    'files',
    'open-requests',
    'drafts',
    ...(this.fileSystem ? (['save-in-place', 'watch'] as const) : []),
    ...(this.folders ? (['folders'] as const) : []),
    ...(takesPictures(this.document) ? (['clipboard-image'] as const) : []),
  ]);

  readonly drafts: DraftStorage = localDrafts(this.document);

  /** Each file that had a handle since the page was loaded, with its `FileRef.key`. */
  private readonly known: { readonly handle: FileHandle; readonly key: string }[] = [];
  /** One handle after the other, so that two of a new file do not get two keys. */
  private identifying: Promise<unknown> = Promise.resolve();

  private readonly watching = new Set<Watching>();
  /** How many saves of this host are under way, by the key of the file. */
  private readonly saving = new Map<string, number>();
  /** Counts the finished saves: what was read while one ran may be older than what it wrote. */
  private saves = 0;

  private readonly queue = signal<readonly Asked[]>([]);
  /** The question to show now. */
  readonly asked = () => this.queue()[0]?.question ?? null;

  async open({
    filters,
    multiple = false,
    failed,
  }: OpenOptions): Promise<readonly OpenedFile[] | null> {
    const patterns = filters.flatMap((filter) => filter.patterns);
    const fileSystem = this.fileSystem;
    try {
      if (fileSystem) {
        const types = filters.map(({ description, patterns }) =>
          pickerType(description, patterns.map(endingOf)),
        );
        const handles = await cancelled(
          fileSystem.showOpenFilePicker({ multiple, ...(types.length > 0 && { types }) }),
        );
        return handles && (await readEach(handles, (handle) => this.readHandle(handle), failed));
      }
      const files = await this.upload(patterns, multiple);
      return files && (await readEach(files, readUpload, failed));
    } catch (error) {
      throw hostError(error);
    }
  }

  async save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef> {
    if (!this.fileSystem) throw new HostUnsupportedError('save-in-place');
    const { handle, content: known, key } = ref as BrowserFileRef;
    if (!handle) throw new HostError('other', `${ref.name} cannot be written in place.`);
    try {
      // Checked right before the file is replaced. A removed file fails here and is not recreated.
      await this.writeOwn(key!, handle, content, async () => {
        const current = await (await handle.getFile()).text();
        if (current !== known && !options?.overwrite) {
          throw new HostError('changed-on-disk', `${ref.name} changed on disk.`);
        }
      });
    } catch (error) {
      throw hostError(error);
    }
    return new BrowserFileRef(handle.name, handle, content, key);
  }

  async saveAs(suggestedName: string, content: string): Promise<FileRef | null> {
    try {
      if (!this.fileSystem) {
        this.download(suggestedName, 'application/yaml', content);
        return new BrowserFileRef(suggestedName);
      }
      const handle = await this.pickSave(this.fileSystem, suggestedName, 'application/yaml');
      if (!handle) return null;
      // The user can pick any file in the dialog; a diagram is YAML and stays out of a JSON one.
      if (/\.json$/i.test(handle.name)) {
        throw new HostError('other', `${handle.name} is a JSON file; save it as a YAML file.`);
      }
      const key = await this.keyOf(handle);
      await this.writeOwn(key, handle, content);
      return new BrowserFileRef(handle.name, handle, content, key);
    } catch (error) {
      throw hostError(error);
    }
  }

  /**
   * One file is saved where the user says. Several are downloaded: writing them into a picked folder
   * would replace files there without a question.
   */
  async exportFiles(files: readonly OutputFile[]): Promise<boolean> {
    try {
      const [first] = files;
      if (this.fileSystem && first && files.length === 1) {
        const handle = await this.pickSave(this.fileSystem, first.name, first.mediaType);
        if (!handle) return false;
        await write(handle, first.content);
        return true;
      }
      for (const file of files) this.download(file.name, file.mediaType, file.content);
      return true;
    } catch (error) {
      throw hostError(error);
    }
  }

  /** Files dropped anywhere on the page. */
  onOpenRequest(open: (file: OpenedFile) => void, failed?: (error: HostError) => void): () => void {
    let stopped = false;
    const over = (event: Event) => {
      const data = filesOf(event);
      if (!data) return;
      // Otherwise the browser shows the file instead of the app, and unsaved work is gone.
      event.preventDefault();
      data.dropEffect = 'copy';
    };
    const drop = (event: Event) => {
      const data = filesOf(event);
      if (!data) return;
      event.preventDefault();
      // The items are only readable while the event runs.
      const dropped = [...(data.items as unknown as Iterable<DroppedItem>)]
        .filter((item) => item.kind === 'file')
        .map((item) => ({
          file: item.getAsFile(),
          handle: this.fileSystem ? item.getAsFileSystemHandle?.().catch(() => null) : undefined,
        }));
      void (async () => {
        for (const { file, handle } of dropped) {
          let name = file?.name;
          try {
            const found = await handle;
            name = found?.name ?? name;
            if (found?.kind === 'directory') throw new HostError('other', 'It is a folder.');
            const opened = found
              ? await this.readHandle(found)
              : file
                ? await readUpload(file)
                : undefined;
            if (opened && !stopped) open(opened);
          } catch (error) {
            if (!stopped) failed?.(unread(name, error));
          }
        }
      })();
    };
    this.document.addEventListener('dragover', over);
    this.document.addEventListener('drop', drop);
    return () => {
      stopped = true;
      this.document.removeEventListener('dragover', over);
      this.document.removeEventListener('drop', drop);
    };
  }

  confirm(question: Question): Promise<string | null> {
    return new Promise((answer) => this.queue.update((queue) => [...queue, { question, answer }]));
  }

  /** Answers the question shown; `null` cancels it. */
  answer(id: string | null): void {
    const [first, ...rest] = this.queue();
    if (!first) return;
    this.queue.set(rest);
    first.answer(id);
  }

  async copy({ text, image }: ClipboardContent): Promise<void> {
    if (image) await this.copyPicture(image);
    else if (text !== undefined) await navigator.clipboard.writeText(text);
  }

  /**
   * Writes before the first `await`: WebKit allows it only within the click, so the picture goes in
   * as a promise.
   */
  private async copyPicture(image: Uint8Array | Promise<Uint8Array>): Promise<void> {
    if (!this.abilities.has('clipboard-image')) {
      throw new HostUnsupportedError('clipboard-image');
    }
    const view = this.document.defaultView!;
    /** Why there is no picture; the browser would only say that the write failed. */
    let failure: { readonly error: unknown } | undefined;
    const png = Promise.resolve(image).then(
      (content) => new Blob([content as BlobPart], { type: PNG_TYPE }),
      (error: unknown) => {
        failure = { error };
        throw error;
      },
    );
    // A browser that refuses the write does not wait for the picture.
    png.catch(() => {});
    try {
      await view.navigator.clipboard.write([new view.ClipboardItem({ [PNG_TYPE]: png })]);
    } catch (error) {
      if (failure) throw failure.error;
      const { name } = error as { name?: string };
      if (name !== 'NotAllowedError') throw hostError(error);
      throw new HostError('denied', 'The browser was not allowed to write to the clipboard.', {
        cause: error,
      });
    }
  }

  /**
   * Looks at the file each time the window gets the focus. A file without a handle cannot be looked
   * at and is not watched. A look that fails for another reason than a removed file, such as a
   * permission that is gone, says nothing; the next focus looks again. No look asks for permission.
   */
  watch(ref: FileRef, changed: () => void): () => void {
    if (!this.fileSystem) throw new HostUnsupportedError('watch');
    const { handle, content, key } = ref as BrowserFileRef;
    const view = this.document.defaultView;
    if (!handle || !view) return () => {};
    const watching: Watching = { key: key!, seen: content! };
    let stopped = false;
    const look = async () => {
      const saves = this.saves;
      let current: string | null;
      try {
        current = await (await handle.getFile()).text();
      } catch (error) {
        if ((error as { name?: unknown } | null)?.name !== 'NotFoundError') return;
        current = null;
      }
      // A save of this host is no change by others; what it has written is seen already.
      if (stopped || this.saving.get(watching.key) || this.saves !== saves) return;
      if (current === watching.seen) return;
      watching.seen = current;
      changed();
    };
    // One look after the other, so that an older state is not reported after a newer one.
    let looking = Promise.resolve();
    const focused = () => {
      looking = looking.then(look).catch((error: unknown) => console.error(error));
    };
    this.watching.add(watching);
    view.addEventListener('focus', focused);
    return () => {
      stopped = true;
      this.watching.delete(watching);
      view.removeEventListener('focus', focused);
    };
  }

  async read(ref: FileRef): Promise<OpenedFile> {
    if (!this.fileSystem) throw new HostUnsupportedError('watch');
    const { handle } = ref as BrowserFileRef;
    if (!handle) throw new HostError('other', `${ref.name} cannot be read again.`);
    try {
      return await this.readHandle(handle);
    } catch (error) {
      throw hostError(error);
    }
  }

  recentFiles(): never {
    throw new HostUnsupportedError('recent-files');
  }

  openRecent(): never {
    throw new HostUnsupportedError('recent-files');
  }

  openFolder(): Promise<FolderRef | null> {
    return this.requireFolders().open();
  }

  /** The folder is not kept across a reload. */
  lastFolder(): Promise<FolderRef | null> {
    this.requireFolders();
    return Promise.resolve(null);
  }

  listFolder(folder: FolderRef, patterns: readonly string[]): Promise<FolderListing> {
    return this.requireFolders().list(folder, patterns);
  }

  async openEntry(entry: FileEntry): Promise<OpenedFile> {
    const handle = this.requireFolders().file(entry);
    try {
      const content = await (await handle.getFile()).text();
      await this.identify(handle, entry.key);
      return { ref: new BrowserFileRef(handle.name, handle, content, entry.key), content };
    } catch (error) {
      throw hostError(error);
    }
  }

  async createFile(
    folder: FolderRef,
    name: string,
    content: string,
    patterns: readonly string[],
  ): Promise<OpenedFile> {
    const { file, key } = await this.requireFolders().create(
      folder,
      name,
      patterns,
      (handle, key, beforeClose) => this.writeOwn(key, handle, content, beforeClose),
    );
    await this.identify(file, key);
    return { ref: new BrowserFileRef(file.name, file, content, key), content };
  }

  renameFile(): never {
    throw new HostUnsupportedError('folder-edit');
  }

  deleteFile(): never {
    throw new HostUnsupportedError('folder-edit');
  }

  setCommands(): never {
    throw new HostUnsupportedError('native-menu');
  }

  extension<X>(_token: HostExtensionToken<X>): X | undefined {
    return undefined;
  }

  /** As `write`, and known to the watches of the file as what this host has written. */
  private async writeOwn(
    key: string,
    handle: FileHandle,
    content: string,
    beforeClose?: () => Promise<void>,
  ): Promise<void> {
    this.saving.set(key, (this.saving.get(key) ?? 0) + 1);
    try {
      await write(handle, content, beforeClose);
      for (const watching of this.watching) if (watching.key === key) watching.seen = content;
    } finally {
      this.saving.set(key, this.saving.get(key)! - 1);
      this.saves++;
    }
  }

  private async readHandle(handle: FileHandle): Promise<OpenedFile> {
    const content = await (await handle.getFile()).text();
    const key = await this.keyOf(handle);
    return { ref: new BrowserFileRef(handle.name, handle, content, key), content };
  }

  /** A handle that cannot be compared counts as another file: a wrong match would show the wrong one. */
  private keyOf(handle: FileHandle): Promise<string> {
    return this.afterOthers(async () => {
      for (const known of this.known) {
        if (await known.handle.isSameEntry(handle).catch(() => false)) return known.key;
      }
      const key = `file-${this.known.length + 1}`;
      this.known.push({ handle, key });
      return key;
    });
  }

  /** Remembers the key of a file of a folder, so that the open dialog gives it the same one. */
  private identify(handle: FileHandle, key: string): Promise<void> {
    return this.afterOthers(async () => {
      if (!this.known.some((known) => known.key === key)) this.known.push({ handle, key });
    });
  }

  private afterOthers<T>(work: () => Promise<T>): Promise<T> {
    const done = this.identifying.then(work);
    this.identifying = done;
    return done;
  }

  private requireFolders(): BrowserFolders<FileHandle> {
    if (!this.folders) throw new HostUnsupportedError('folders');
    return this.folders;
  }

  private pickSave(
    fileSystem: FileSystemAccess,
    suggestedName: string,
    mediaType: string,
  ): Promise<FileHandle | null> {
    // The last two parts of a YAML file, or else the last one, as far as the browser takes it.
    const ending = [/\.[a-z0-9]+\.yaml$/i, /\.[a-z0-9]+$/i]
      .map((pattern) => pattern.exec(suggestedName)?.[0])
      .find((found) => found !== undefined && found.length <= MAX_ENDING);
    return cancelled(
      fileSystem.showSaveFilePicker({
        suggestedName,
        ...(ending && {
          types: [{ description: `*${ending}`, accept: { [mediaType]: [ending] } }],
        }),
      }),
    );
  }

  private upload(patterns: readonly string[], multiple: boolean): Promise<File[] | null> {
    return new Promise((resolve) => {
      const input = this.document.createElement('input');
      input.type = 'file';
      input.multiple = multiple;
      // Only the last extension: not every browser filters by `.uml.yaml`.
      input.accept = [...new Set(patterns.map((pattern) => /\.[^.]*$/.exec(pattern)?.[0]))].join();
      input.addEventListener('change', () =>
        resolve(input.files?.length ? [...input.files] : null),
      );
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }

  private download(name: string, type: string, content: string | Uint8Array): void {
    const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url));
  }
}

const PNG_TYPE = 'image/png';

/** Not every browser can, and none outside a secure context. */
function takesPictures({ defaultView }: Document): boolean {
  return (
    typeof defaultView?.ClipboardItem === 'function' &&
    typeof defaultView.navigator.clipboard?.write === 'function'
  );
}

/** A save picker throws for a longer ending, the dot included. */
const MAX_ENDING = 16;

const DRAFT_PREFIX = 'cartouche-draft:';

/** One entry per draft, so that a damaged one does not take the others with it. */
function localDrafts(document: Document): DraftStorage {
  // Looked up at each call: a browser that blocks storage throws on the access itself.
  const use = <T>(work: (storage: Storage) => T): T => {
    try {
      return work(document.defaultView!.localStorage);
    } catch (error) {
      throw hostError(error);
    }
  };
  return {
    list: async () =>
      use((storage) =>
        Object.keys(storage)
          .filter((key) => key.startsWith(DRAFT_PREFIX))
          .map((key) => readDraft(key.slice(DRAFT_PREFIX.length), storage.getItem(key))),
      ),
    write: async (draft) =>
      use((storage) => storage.setItem(DRAFT_PREFIX + draft.id, JSON.stringify(draft))),
    remove: async (id) => use((storage) => storage.removeItem(DRAFT_PREFIX + id)),
    ...draftClaims(document),
  };
}

function readDraft(id: string, stored: string | null): StoredDraft {
  let entry: Record<string, unknown> = {};
  try {
    entry = (JSON.parse(stored ?? '') as Record<string, unknown> | null) ?? {};
  } catch {
    // Reported below.
  }
  const { name, content, savedAt, order, shownAt, file, token, base } = entry;
  if (typeof name === 'string' && typeof content === 'string' && typeof savedAt === 'string') {
    return {
      id,
      name,
      content,
      savedAt,
      ...(typeof order === 'number' && { order }),
      ...(typeof shownAt === 'number' && { shownAt }),
      ...(typeof file === 'string' && { file }),
      ...(typeof token === 'string' && typeof base === 'string' && { token, base }),
    };
  }
  return {
    id,
    error: 'The stored entry is damaged.',
    ...(typeof name === 'string' && { name }),
    content: typeof content === 'string' ? content : (stored ?? ''),
  };
}

function fileSystemOf(document: Document): FileSystemAccess | undefined {
  const view = document.defaultView as unknown as Partial<FileSystemAccess> | null;
  return view?.showOpenFilePicker && view.showSaveFilePicker
    ? (view as FileSystemAccess)
    : undefined;
}

/** A file of a folder is saved in place, so there are no folders without the file system. */
function foldersOf(
  fileSystem: FileSystemAccess | undefined,
): BrowserFolders<FileHandle> | undefined {
  const picker = fileSystem as Partial<DirectoryPicker<FileHandle>> | undefined;
  return picker?.showDirectoryPicker
    ? new BrowserFolders(picker as DirectoryPicker<FileHandle>)
    : undefined;
}

/** `*.uml.yaml` → `.uml.yaml`. */
function endingOf(pattern: string): string {
  return pattern.replace(/^\*/, '');
}

function pickerType(description: string, endings: readonly string[]): PickerType {
  return { description, accept: { 'application/yaml': endings } };
}

async function readUpload(file: File): Promise<OpenedFile> {
  return { ref: new BrowserFileRef(file.name), content: await file.text() };
}

/** Reads all at once and keeps their order; one that cannot be read does not stop the others. */
async function readEach<T extends { readonly name: string }>(
  sources: readonly T[],
  read: (source: T) => Promise<OpenedFile>,
  failed: OpenOptions['failed'],
): Promise<OpenedFile[]> {
  const results = await Promise.allSettled(sources.map(read));
  return results.flatMap((result, at) => {
    if (result.status === 'fulfilled') return [result.value];
    failed?.(unread(sources[at]!.name, result.reason));
    return [];
  });
}

/** Why a file could not be read, with its name. */
function unread(name: string | undefined, error: unknown): HostError {
  const { code, message } = hostError(error);
  const what = name === undefined ? 'A file' : `"${name}"`;
  return new HostError(code, `${what} could not be opened: ${message}`, { cause: error });
}

/**
 * Writes the whole file or nothing: the browser writes beside the file and replaces it on `close()`,
 * so a failure has to `abort()`.
 */
async function write(
  handle: FileHandle,
  content: string | Uint8Array,
  beforeClose?: () => Promise<void>,
): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(content);
    await beforeClose?.();
    await writable.close();
  } catch (error) {
    await writable.abort?.().catch(() => undefined);
    throw error;
  }
}

/** A picker the user closes rejects with `AbortError`. */
async function cancelled<T>(picker: Promise<T>): Promise<T | null> {
  try {
    return await picker;
  } catch (error) {
    if ((error as { name?: unknown } | null)?.name === 'AbortError') return null;
    throw error;
  }
}

const ERRORS = {
  NotFoundError: ['not-found', 'The file no longer exists.'],
  NotAllowedError: ['denied', 'The browser was not allowed to access the file.'],
  SecurityError: ['denied', 'The browser was not allowed to access the file.'],
  QuotaExceededError: ['no-space', 'There is not enough space.'],
} as const;

function hostError(error: unknown): HostError {
  if (error instanceof HostError) return error;
  const { name, message } = error as { name?: string; message?: string };
  const [code, text] = ERRORS[name as keyof typeof ERRORS] ?? [
    'other' as const,
    message || 'The file could not be accessed.',
  ];
  return new HostError(code, text, { cause: error });
}

/** The data of a drag that carries files, not text or a part of the page. */
function filesOf(event: Event): DataTransfer | null {
  const data = (event as DragEvent).dataTransfer;
  return data && [...data.types].includes('Files') ? data : null;
}
