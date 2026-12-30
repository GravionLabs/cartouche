// Follows Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/csharp.ts at
// commit 21110058068aa87aa72a8727f364d83034a9b2bf.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type CodeParser, createParser, type Language } from '@gravionlabs/cartouche-code';

const parsers = new Map<string, Promise<CodeParser>>();

/**
 * The parser of a language, created on first use (the grammar of C# is about 5 MB of WebAssembly)
 * and shared. The build copies both `.wasm` files beside the bundle, which is `__dirname`.
 */
export function loadParser({ id, grammar }: Language): Promise<CodeParser> {
  let parser = parsers.get(id);
  if (!parser) {
    parser = (async () =>
      createParser({
        grammar: new Uint8Array(await readFile(join(__dirname, grammar))),
        runtime: join(__dirname, 'web-tree-sitter.wasm'),
      }))().catch((error: unknown) => {
      // A failed start is tried again next time.
      parsers.delete(id);
      throw error;
    });
    parsers.set(id, parser);
  }
  return parser;
}
