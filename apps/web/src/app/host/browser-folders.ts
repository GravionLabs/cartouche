import {
  type FileEntry,
  fileEnding,
  fileNameProblem,
  type FolderEntry,
  type FolderListing,
  type FolderRef,
  HostError,
} from '@gravionlabs/cartouche-editor';

/*
 * The folders of the web app (ADR 0020), over `showDirectoryPicker`: the filter, the skipped names,
 * the name rules and the limits are those of the desktop app. The browser does not say which files
 * the system hides, so only a leading dot hides one here.
 */

/** The part of a `FileSystemFileHandle` used here. */
export interface DiskFile {
  readonly kind?: 'file' | 'directory';
  readonly name: string;
  getFile(): Promise<File>;
}

/** The part of a `FileSystemDirectoryHandle` used here. */
interface Directory<F extends DiskFile> {
  readonly kind: 'directory';
  readonly name: string;
  values(): AsyncIterable<F | Directory<F>>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<F>;
  removeEntry(name: string): Promise<void>;
  isSameEntry(other: Directory<F>): Promise<boolean>;
}

export interface DirectoryPicker<F extends DiskFile> {
  showDirectoryPicker(): Promise<Directory<F>>;
}

/** Writes `content` to `file`, unless `beforeClose` throws. */
type Write<F> = (file: F, key: string, beforeClose: () => Promise<void>) => Promise<void>;

/** Where a listing is cut: levels below the chosen folder, listed entries, entries looked at. */
const LIMITS = { depth: 8, entries: 5_000, looked: 50_000 };

const SKIPPED = new Set(['node_modules', 'target']);

/** The chosen folder or one below it. */
class Folder<F extends DiskFile> implements FolderRef {
  constructor(
    readonly name: string,
    readonly handle: Directory<F>,
    /** Equal in every listing: the chosen folder, and the way from it. */
    readonly key: string,
    /** Levels below the chosen folder. */
    readonly depth: number,
  ) {}
}

class ListedFolder<F extends DiskFile> extends Folder<F> implements FolderEntry {
  readonly kind = 'folder';

  constructor(
    { name, handle, key, depth }: Folder<F>,
    readonly entries: readonly (FolderEntry | FileEntry)[],
    readonly unreadable?: boolean,
  ) {
    super(name, handle, key, depth);
  }
}

/** A folder while the tree is walked. */
interface Node<F extends DiskFile> {
  readonly folder: Folder<F>;
  readonly parent?: Node<F>;
  readonly files: F[];
  readonly folders: Node<F>[];
  unreadable: boolean;
  /** It holds a diagram, somewhere below, or cannot be read. */
  listed: boolean;
}

/** The folders picked in one page, and the files listed in them. */
export class BrowserFolders<F extends DiskFile> {
  private readonly chosen: Directory<F>[] = [];
  /** Every file listed or made, by its key. */
  private readonly files = new Map<string, F>();
  /** One new file after the other, so that the second of a name sees the first. */
  private creating: Promise<unknown> = Promise.resolve();

  constructor(private readonly picker: DirectoryPicker<F>) {}

  /** `null` when cancelled. */
  async open(): Promise<FolderRef | null> {
    let handle: Directory<F>;
    try {
      // To read only: a picker that asks to write as well takes a refusal for a cancel. The browser
      // asks to write at the first change, and says when that is refused.
      handle = await this.picker.showDirectoryPicker();
    } catch (error) {
      if (nameOf(error) === 'AbortError') return null;
      throw folderError(error);
    }
    return new Folder(handle.name, handle, `folder-${await this.numberOf(handle)}/`, 0);
  }

  async list(ref: FolderRef, patterns: readonly string[]): Promise<FolderListing> {
    const chosen = this.folderOf(ref);
    const endings = patterns.map((pattern) => pattern.replace(/^\*/, '').toLowerCase());
    const node = (folder: Folder<F>, parent?: Node<F>): Node<F> => ({
      folder,
      parent,
      files: [],
      folders: [],
      unreadable: false,
      listed: !parent,
    });
    const root = node(chosen);
    const cut: { depth?: number; entries?: number } = {};
    let listed = 0;
    /** Lists a folder and those above it, with `files` files in it; `false` when that is too much. */
    const add = (at: Node<F>, files: number): boolean => {
      const above: Node<F>[] = [];
      for (let each = at; !each.listed; each = each.parent!) above.push(each);
      if (listed + above.length + files > LIMITS.entries) return false;
      listed += above.length + files;
      for (const each of above) each.listed = true;
      return true;
    };

    let looked = 0;
    const queue = [root];
    // Level by level, so that a cut listing holds what is nearest.
    walk: for (const at of queue) {
      const files: F[] = [];
      const folders: Directory<F>[] = [];
      let full = false;
      try {
        for await (const child of at.folder.handle.values()) {
          if (looked >= LIMITS.looked) {
            full = true;
            break;
          }
          looked++;
          if (child.name.startsWith('.')) continue;
          if (child.kind === 'directory') {
            if (!SKIPPED.has(child.name)) folders.push(child as Directory<F>);
          } else if (endings.some((ending) => child.name.toLowerCase().endsWith(ending))) {
            files.push(child as F);
          }
        }
      } catch (error) {
        if (at === root) throw folderError(error);
        // Removed since its parent was read: it is no longer there to list.
        if (nameOf(error) === 'NotFoundError') continue;
        if (!add(at, 0)) {
          cut.entries = LIMITS.entries;
          break;
        }
        at.unreadable = true;
        continue;
      }
      for (const file of files.sort(byName)) {
        if (!add(at, 1)) {
          cut.entries = LIMITS.entries;
          break walk;
        }
        at.files.push(file);
      }
      if (full) {
        cut.entries = LIMITS.looked;
        break;
      }
      for (const handle of folders.sort(byName)) {
        const depth = at.folder.depth + 1;
        if (depth > LIMITS.depth) {
          cut.depth = LIMITS.depth;
          continue;
        }
        const key = keyIn(at.folder, handle.name);
        const below = node(new Folder(handle.name, handle, key, depth), at);
        at.folders.push(below);
        queue.push(below);
      }
    }
    const tree = this.tree(root);
    return cut.depth === undefined && cut.entries === undefined
      ? { root: tree }
      : { root: tree, cut };
  }

  /** The handle of a listed file. */
  file({ name, key }: FileEntry): F {
    const found = this.files.get(key);
    if (!found) throw new HostError('denied', `${name} is not in an opened folder.`);
    return found;
  }

  /**
   * Makes the file `name` in the folder through `write`, and replaces none. The browser has no call
   * that creates a file only if there is none, so this looks first and writes nothing into a file
   * that has content.
   */
  async create(
    ref: FolderRef,
    name: string,
    patterns: readonly string[],
    write: Write<F>,
  ): Promise<{ readonly file: F; readonly key: string }> {
    const folder = this.folderOf(ref);
    checkNewName(name, patterns);
    const made = this.creating.then(() => this.createNow(folder, name, write));
    this.creating = made.catch(() => undefined);
    return made;
  }

  private async createNow(folder: Folder<F>, name: string, write: Write<F>) {
    const { handle } = folder;
    const taken = () => new HostError('other', `${name} exists already.`);
    try {
      await handle.getFileHandle(name);
      throw taken();
    } catch (error) {
      // A folder of that name.
      if (nameOf(error) === 'TypeMismatchError') throw taken();
      if (nameOf(error) !== 'NotFoundError') throw createError(name, error);
    }
    try {
      const file = await handle.getFileHandle(name, { create: true });
      const empty = async () => {
        if ((await file.getFile()).size > 0) throw taken();
      };
      await empty();
      const key = keyIn(folder, name);
      try {
        await write(file, key, empty);
      } catch (error) {
        // The empty file is the one made here; it must not stay and take the name.
        await empty()
          .then(() => handle.removeEntry(name))
          .catch(() => undefined);
        throw error;
      }
      this.files.set(key, file);
      return { file, key };
    } catch (error) {
      throw createError(name, error);
    }
  }

  private tree({ folder, files, folders, unreadable }: Node<F>): FolderEntry {
    const below = folders.filter((each) => each.listed).map((each) => this.tree(each));
    const own = files.map((file): FileEntry => {
      const key = keyIn(folder, file.name);
      this.files.set(key, file);
      return { kind: 'file', name: file.name, key };
    });
    return new ListedFolder(folder, [...below, ...own], unreadable || undefined);
  }

  private folderOf(ref: FolderRef): Folder<F> {
    if (ref instanceof Folder) return ref as Folder<F>;
    throw new HostError('denied', `${ref.name} was not opened.`);
  }

  /** The same folder picked again keeps its number, and so its files keep their keys. */
  private async numberOf(handle: Directory<F>): Promise<number> {
    for (const [at, known] of this.chosen.entries()) {
      if (await known.isSameEntry(handle).catch(() => false)) return at + 1;
    }
    return this.chosen.push(handle);
  }
}

function keyIn({ key }: Folder<DiskFile>, name: string): string {
  return `${key}${key.endsWith('/') ? '' : '/'}${name}`;
}

function byName(a: { name: string }, b: { name: string }): number {
  const [first, second] = [a.name.toLowerCase(), b.name.toLowerCase()];
  return first < second ? -1 : Number(first > second);
}

/** As `MemoryHost` and the desktop app check it. */
function checkNewName(name: string, patterns: readonly string[]): void {
  const ending = fileEnding(name, patterns);
  const problem =
    fileNameProblem(name) ??
    (ending === '' || name.length === ending.length
      ? `"${name}" does not have the ending of the diagram.`
      : /\.json$/i.test(name)
        ? `${name} is a JSON file.`
        : null);
  if (problem) throw new HostError('denied', problem);
}

function nameOf(error: unknown): unknown {
  return (error as { name?: unknown } | null)?.name;
}

function createError(name: string, error: unknown): HostError {
  // The browser refuses a name the system cannot take.
  if (nameOf(error) === 'TypeError') {
    return new HostError('other', `"${name}" is no file name.`, { cause: error });
  }
  return folderError(error);
}

const ERRORS = {
  NotFoundError: ['not-found', 'The folder no longer exists.'],
  NotAllowedError: ['denied', 'The browser was not allowed to access the folder.'],
  SecurityError: ['denied', 'The browser was not allowed to access the folder.'],
  QuotaExceededError: ['no-space', 'There is not enough space.'],
} as const;

function folderError(error: unknown): HostError {
  if (error instanceof HostError) return error;
  const { message } = error as { message?: string };
  const [code, text] = ERRORS[nameOf(error) as keyof typeof ERRORS] ?? [
    'other' as const,
    message || 'The folder could not be accessed.',
  ];
  return new HostError(code, text, { cause: error });
}
