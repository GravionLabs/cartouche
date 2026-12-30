// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/paths.ts at commit
// 58d8016414153d1d95d87b334252690f5e75b6d6. Here it keeps reading inside the allowed folders.

import { readFileSync, realpathSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { YAML_LIMITS } from '@gravionlabs/cartouche-format';
import type { PageFiles } from './page';

/** Whether `file` is below `folder`; both are absolute and compared as written. */
function isInside(folder: string, file: string): boolean {
  const relative = path.relative(folder, file);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/**
 * The file that a link in a Markdown document names. As in VS Code, a link that starts with `/` is
 * seen from the one of `folders` that the document is in, any other one from the folder of the
 * document. Without a document, both are seen from the first of `folders`.
 */
export function resolveLink(
  link: string,
  folders: readonly string[],
  document: string | undefined,
): string | undefined {
  const own = document ? folders.find((folder) => isInside(folder, document)) : undefined;
  const root = own ?? folders[0];
  if (root === undefined) return undefined;
  if (link.startsWith('/')) return path.join(root, link);
  return path.resolve(document ? path.dirname(document) : root, link);
}

/**
 * The text of a file inside one of `folders`, or `undefined`. The path as written has to be inside
 * one of them, so that nothing outside is even looked at (a network share of Windows,
 * for one); so has the file that its symbolic links lead to. Only a file of a size that the reader
 * takes is read.
 */
export function readFileInside(file: string, folders: readonly string[]): string | undefined {
  if (!folders.some((folder) => isInside(folder, file))) return undefined;
  try {
    const real = realpathSync(file);
    if (!folders.some((folder) => isInside(realpathSync(folder), real))) return undefined;
    const stat = statSync(real);
    // A pipe or a device would block or never end.
    if (!stat.isFile() || stat.size > YAML_LIMITS.maxBytes) return undefined;
    return readFileSync(real, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * The linked files of a page for Node: only those inside one of `folders`, as absolute paths, are
 * read. `folders` is asked at every link, as the folders of a workspace change.
 */
export function filesInside(folders: () => readonly string[]): PageFiles {
  return (link, page) => {
    const allowed = folders();
    const file = resolveLink(link, allowed, page);
    return file === undefined ? undefined : readFileInside(file, allowed);
  };
}
