// Looks up the files that a diagram names; the only code of `lint` that reads a file no argument names.

import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DiagramFormatError,
  type LinkedFile,
  readDocumentKind,
  YAML_LIMITS,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

/**
 * What stands at a path relative to the folder of `file`: `undefined` for what may not be read or is
 * larger than any diagram. Only regular files are opened; a folder, a pipe or a device is no diagram.
 */
export function linkedFilesBeside(file: string): (path: string) => LinkedFile | undefined {
  const folder = dirname(file);
  return (path) => {
    const target = join(folder, path);
    let text: string;
    try {
      const stats = statSync(target);
      if (!stats.isFile()) return { found: true };
      if (stats.size > YAML_LIMITS.maxBytes) return undefined;
      text = readFileSync(target, 'utf8');
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      // ENOTDIR: a part of the path before the last is a file.
      return code === 'ENOENT' || code === 'ENOTDIR' ? { found: false } : undefined;
    }
    try {
      return { found: true, kind: readDocumentKind(text, kindRegistry) };
    } catch (error) {
      if (!(error instanceof DiagramFormatError)) throw error;
      return { found: true };
    }
  };
}
