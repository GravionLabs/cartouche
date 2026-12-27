import type { FileEntry, FolderEntry } from '@gravionlabs/cartouche-editor';

export type TreeEntry = FolderEntry | FileEntry;

/** Where a listed file is: the folders around it, the outermost first, without the chosen one. */
export interface Place {
  readonly file: FileEntry;
  readonly folders: readonly FolderEntry[];
}

/** The place of every file below `entries`, by its key. */
export function places(
  entries: readonly TreeEntry[],
  folders: readonly FolderEntry[] = [],
  found = new Map<string, Place>(),
): Map<string, Place> {
  for (const entry of entries) {
    if (entry.kind === 'file') found.set(entry.key, { file: entry, folders });
    else places(entry.entries, [...folders, entry], found);
  }
  return found;
}

/**
 * The entries with a file put back where it was, and the folders around it that are gone with it: a
 * deleted file keeps its place while it is open.
 */
export function withFile(
  entries: readonly TreeEntry[],
  { file, folders }: Place,
): readonly TreeEntry[] {
  const [folder, ...inner] = folders;
  if (!folder) return insert(entries, file);
  const there = entries.find(
    (entry): entry is FolderEntry => entry.kind === 'folder' && entry.key === folder.key,
  );
  const filled: FolderEntry = {
    ...(there ?? { ...folder, entries: [] }),
    entries: withFile(there?.entries ?? [], { file, folders: inner }),
  };
  return there
    ? entries.map((entry) => (entry === there ? filled : entry))
    : insert(entries, filled);
}

/** Folders first, then by name, as a host lists them. */
function insert(entries: readonly TreeEntry[], added: TreeEntry): readonly TreeEntry[] {
  const at = entries.findIndex(
    (entry) =>
      (Number(added.kind === 'file') - Number(entry.kind === 'file') ||
        added.name.localeCompare(entry.name)) < 0,
  );
  return at < 0 ? [...entries, added] : [...entries.slice(0, at), added, ...entries.slice(at)];
}
