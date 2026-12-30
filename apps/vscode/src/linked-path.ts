// Which file a path in a diagram names, and whether it may be opened (ADR 1017). Without VS Code: the
// paths are those of its addresses, with `/`, whatever the file system.

import type { FailureCode } from '@gravionlabs/cartouche-editor-protocol';
import { isRelativePath } from '@gravionlabs/cartouche-format/relative-path';
import { yamlEnding } from './kinds';

/** Why the file is not opened; the message names no path. */
export class LinkedPathError extends Error {
  override readonly name = 'LinkedPathError';

  constructor(
    readonly code: Extract<FailureCode, 'denied' | 'not-found'>,
    message: string,
  ) {
    super(message);
  }
}

/** What is at a path; `link` for a symbolic link, wherever it leads. */
export type Entry = 'file' | 'folder' | 'link' | 'other' | 'missing';

export interface LinkedPath {
  /** The path of the document that holds the reference. */
  readonly document: string;
  /** The path of the workspace folder that holds the document, if one does. */
  readonly folder: string | undefined;
  /** As it is written in the document. */
  readonly path: string;
}

/**
 * The path of the file, seen from the folder of the document. It has to be inside the workspace
 * folder, else inside the folder of the document, and no part of it below that folder may be a
 * symbolic link: a file system of VS Code does not tell where one leads. What the path alone rules
 * out is refused before `entryAt` is asked for anything.
 */
export async function resolveLinkedPath(
  linked: LinkedPath,
  entryAt: (path: string) => Promise<Entry>,
): Promise<string> {
  const { parts, reach } = resolve(linked);
  // From the top, so that nothing behind a link is looked at.
  for (let length = reach + 1; length <= parts.length; length++) {
    const entry = await entryAt(join(parts.slice(0, length)));
    if (entry === 'link') throw denied('The path leads through a symbolic link.');
    if (entry === 'missing') throw new LinkedPathError('not-found', 'There is no such file.');
    if (length === parts.length && entry !== 'file') throw denied('It is not a file.');
  }
  return join(parts);
}

/** The parts of the path, the first `reach` of which are the folder it may not leave. */
function resolve({ document, folder, path }: LinkedPath): {
  readonly parts: readonly string[];
  readonly reach: number;
} {
  if (path === '') throw denied('The path is empty.');
  if (!isRelativePath(path)) throw denied('The path is not relative.');
  // Windows takes it for a separator, so `..\` would lead out unseen.
  if (path.includes('\\')) throw denied('The path has a "\\"; folders are separated by "/".');
  const parts = split(document).slice(0, -1);
  const reach =
    folder !== undefined && holds(split(folder), parts) ? split(folder).length : parts.length;
  for (const part of split(path)) {
    if (part === '.') continue;
    if (part === '..') {
      if (parts.length === reach) throw denied('The path leads out of the folder.');
      parts.pop();
    } else if (/^[. ]+$/.test(part)) {
      // Windows drops dots and spaces at the end of a name, so this may be another `..`.
      throw denied('The path has a folder without a name.');
    } else {
      parts.push(part);
    }
  }
  if (parts.length === reach || yamlEnding(parts.at(-1)!) === undefined) {
    throw denied('The file does not have the ending of a diagram in YAML.');
  }
  return { parts, reach };
}

/** Without regard to case, as VS Code finds the workspace folder of a file where the disk has none. */
function holds(folder: readonly string[], parts: readonly string[]): boolean {
  return folder.every((part, index) => part.toLowerCase() === parts[index]?.toLowerCase());
}

const split = (path: string) => path.split('/').filter((part) => part !== '');
const join = (parts: readonly string[]) => `/${parts.join('/')}`;
const denied = (message: string) => new LinkedPathError('denied', message);
