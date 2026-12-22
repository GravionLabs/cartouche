import { DOCUMENT, inject, Injectable, signal } from '@angular/core';
import {
  type ClipboardContent,
  type DraftStorage,
  type FileRef,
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
  ) {}

  get readOnly(): boolean {
    return !this.handle;
  }
}

/**
 * The host of the web app. With the File System Access API it saves files in place; where that is
 * missing, files are opened by upload and saved by download. Files dropped on the page are asked to
 * be opened. Drafts are kept in the local storage of the browser.
 */
@Injectable({ providedIn: 'root' })
export class BrowserHost implements Host {
  private readonly document = inject(DOCUMENT);
  private readonly fileSystem = fileSystemOf(this.document);
  readonly abilities: ReadonlySet<HostAbility> = new Set<HostAbility>([
    'files',
    'open-requests',
    'drafts',
    ...(this.fileSystem ? (['save-in-place'] as const) : []),
  ]);

  readonly drafts: DraftStorage = localDrafts(this.document);

  private readonly queue = signal<readonly Asked[]>([]);
  /** The question to show now. */
  readonly asked = () => this.queue()[0]?.question ?? null;

  async open({ filters, multiple = false }: OpenOptions): Promise<readonly OpenedFile[] | null> {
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
        return handles && (await Promise.all(handles.map(readHandle)));
      }
      const files = await this.upload(patterns, multiple);
      return files && (await Promise.all(files.map(readUpload)));
    } catch (error) {
      throw hostError(error);
    }
  }

  async save(ref: FileRef, content: string, options?: SaveOptions): Promise<FileRef> {
    if (!this.fileSystem) throw new HostUnsupportedError('save-in-place');
    const { handle, content: known } = ref as BrowserFileRef;
    if (!handle) throw new HostError('other', `${ref.name} cannot be written in place.`);
    try {
      // Checked right before the file is replaced. A removed file fails here and is not recreated.
      await write(handle, content, async () => {
        const current = await (await handle.getFile()).text();
        if (current !== known && !options?.overwrite) {
          throw new HostError('changed-on-disk', `${ref.name} changed on disk.`);
        }
      });
    } catch (error) {
      throw hostError(error);
    }
    return new BrowserFileRef(handle.name, handle, content);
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
        throw new HostError('other', `${handle.name} is a JSON file; save as *.uml.yaml.`);
      }
      await write(handle, content);
      return new BrowserFileRef(handle.name, handle, content);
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
          try {
            const found = await handle;
            if (found?.kind === 'directory') {
              throw new HostError('other', `${found.name} is a folder.`);
            }
            const opened = found
              ? await readHandle(found)
              : file
                ? await readUpload(file)
                : undefined;
            if (opened && !stopped) open(opened);
          } catch (error) {
            if (!stopped) failed?.(hostError(error));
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
    if (image) throw new HostUnsupportedError('clipboard-image');
    if (text !== undefined) await navigator.clipboard.writeText(text);
  }

  watch(): never {
    throw new HostUnsupportedError('watch');
  }

  read(): never {
    throw new HostUnsupportedError('watch');
  }

  recentFiles(): never {
    throw new HostUnsupportedError('recent-files');
  }

  openRecent(): never {
    throw new HostUnsupportedError('recent-files');
  }

  setCommands(): never {
    throw new HostUnsupportedError('native-menu');
  }

  extension<X>(_token: HostExtensionToken<X>): X | undefined {
    return undefined;
  }

  private pickSave(
    fileSystem: FileSystemAccess,
    suggestedName: string,
    mediaType: string,
  ): Promise<FileHandle | null> {
    const ending = /(\.[a-z0-9]+\.yaml|\.[a-z0-9]+)$/i.exec(suggestedName)?.[0];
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
  };
}

function readDraft(id: string, stored: string | null): StoredDraft {
  try {
    const { name, content, savedAt } = JSON.parse(stored ?? '') as Record<string, unknown>;
    if (typeof name === 'string' && typeof content === 'string' && typeof savedAt === 'string') {
      return { id, name, content, savedAt };
    }
  } catch {
    // Reported below.
  }
  return { id, error: 'The stored entry is damaged.' };
}

function fileSystemOf(document: Document): FileSystemAccess | undefined {
  const view = document.defaultView as unknown as Partial<FileSystemAccess> | null;
  return view?.showOpenFilePicker && view.showSaveFilePicker
    ? (view as FileSystemAccess)
    : undefined;
}

/** `*.uml.yaml` → `.uml.yaml`. */
function endingOf(pattern: string): string {
  return pattern.replace(/^\*/, '');
}

function pickerType(description: string, endings: readonly string[]): PickerType {
  return { description, accept: { 'application/yaml': endings } };
}

async function readHandle(handle: FileHandle): Promise<OpenedFile> {
  const content = await (await handle.getFile()).text();
  return { ref: new BrowserFileRef(handle.name, handle, content), content };
}

async function readUpload(file: File): Promise<OpenedFile> {
  return { ref: new BrowserFileRef(file.name), content: await file.text() };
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
