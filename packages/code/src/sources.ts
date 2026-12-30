// Mostly copied from Ariadne (https://github.com/GravionLabs/ariadne): `findCSharpFiles` in
// packages/masstransit/src/sources.ts. New here: every language that is read, symbolic links, and a folder
// that cannot be listed.

import { type CodeWarning, compareText } from './class-diagram';
import { CODE_LIMITS } from './import';
import { languageOf } from './languages';

/** One entry of a folder, as the program (Node, VS Code) lists it. */
export interface FolderEntry {
  readonly name: string;
  /** The path of the entry, as the program writes it. */
  readonly path: string;
  readonly directory: boolean;
  readonly symbolicLink: boolean;
}

export type ListFolder = (folder: string) => Promise<readonly FolderEntry[]>;

export interface FoundSources {
  readonly paths: readonly string[];
  /** Folders that are not read, and the end of the walk at the limit. */
  readonly warnings: readonly CodeWarning[];
}

/** Folders of build output and dependencies. */
const SKIPPED_FOLDERS = new Set(['bin', 'obj', 'node_modules']);

/** Code that a tool wrote. */
const GENERATED = /\.(g|designer)\.cs$/i;

/** Whether a file that is found in a folder is read. */
const isSource = (name: string): boolean => languageOf(name) !== undefined && !GENERATED.test(name);

/**
 * The files of source code below `folders`, each once, in an order that is the same on every system:
 * the folders one after the other, the files of a folder before those of its subfolders, each sorted
 * by name. Without `bin/`, `obj/`, `node_modules/`, folders with a leading dot, generated C# and
 * symbolic links. After `limit` files the walk stops with a warning.
 *
 * @throws what `list` throws for one of `folders`; a subfolder that it cannot list gives a warning
 */
export async function findSources(
  folders: readonly string[],
  list: ListFolder,
  limit: number = CODE_LIMITS.maxFiles,
): Promise<FoundSources> {
  const paths = new Set<string>();
  const warnings: CodeWarning[] = [];
  for (const folder of folders) {
    const queue = [folder];
    for (let next = 0; next < queue.length; next++) {
      const current = queue[next]!;
      let entries: readonly FolderEntry[];
      try {
        entries = await list(current);
      } catch (error) {
        if (current === folder) throw error;
        const message = 'The folder is left out: it cannot be read';
        warnings.push({ path: current, line: 1, message });
        continue;
      }
      for (const entry of [...entries].sort((a, b) => compareText(a.name, b.name))) {
        if (entry.symbolicLink) continue;
        if (entry.directory) {
          const name = entry.name.toLowerCase();
          if (!SKIPPED_FOLDERS.has(name) && !name.startsWith('.')) queue.push(entry.path);
        } else if (isSource(entry.name) && !paths.has(entry.path)) {
          if (paths.size === limit) {
            const message = `The walk stops at the limit of ${limit} files; the other files are left out`;
            warnings.push({ path: current, line: 1, message });
            return { paths: [...paths], warnings };
          }
          paths.add(entry.path);
        }
      }
    }
  }
  return { paths: [...paths], warnings };
}
