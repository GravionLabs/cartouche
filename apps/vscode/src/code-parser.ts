// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/csharp.ts at
// commit 21110058068aa87aa72a8727f364d83034a9b2bf.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createParser } from '@gravionlabs/cartouche-code';
import { createParsers } from './parsers';

/**
 * The parser of a language on the desktop (the grammar of C# is about 5 MB of WebAssembly). The
 * build copies both `.wasm` files beside the bundle, which is `__dirname`.
 */
export const loadParser = createParsers(async ({ grammar }) =>
  createParser({
    grammar: new Uint8Array(await readFile(join(__dirname, grammar))),
    runtime: join(__dirname, 'web-tree-sitter.wasm'),
  }),
);
