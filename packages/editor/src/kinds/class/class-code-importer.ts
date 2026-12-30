import type { CodeParser, CodeWarning, LoadParser } from '@gravionlabs/cartouche-code';
import type { Importer } from '@gravionlabs/cartouche-format';
import type { ClassDiagram } from '@gravionlabs/cartouche-uml';
import { loadChunk } from '../../documents/load-reader';

/** The patterns of the languages of `packages/code`, which is not loaded to offer them. */
export const CODE_PATTERNS = ['*.cs'];

const MAX_WARNINGS = 20;

/**
 * Makes one class diagram of the files of source code that are picked together. The code that reads
 * them and the parser, several megabytes of WebAssembly, are loaded with the first file and then
 * kept; a load that failed is tried again with the next one.
 */
export function classCodeImporter(loadParser: LoadParser = fetchParser): Importer<ClassDiagram> {
  const parsers = new Map<string, Promise<CodeParser>>();
  const load: LoadParser = (language) => {
    let parser = parsers.get(language.id);
    if (!parser) {
      parser = loadChunk(() => loadParser(language)).catch((error: unknown) => {
        parsers.delete(language.id);
        throw error;
      });
      parsers.set(language.id, parser);
    }
    return parser;
  };
  return {
    id: 'code',
    label: 'Source code',
    filePatterns: CODE_PATTERNS,
    together: true,
    import: async (files) => {
      const { importCode, TooManyTypesError } = await loadChunk(
        () => import('@gravionlabs/cartouche-code'),
      );
      const sources = files.map(({ name, content }) => ({ path: name, content }));
      // As the name of the document, which is that of the first file.
      const name = files[0]!.name.replace(/\.[^.]*$/, '');
      try {
        const { diagram, warnings } = await importCode(sources, { name }, load);
        const notes = notesOf(warnings);
        if (diagram.classes.length === 0)
          throw new Error(['No type was found.', ...notes].join(' '));
        return { model: diagram, notes };
      } catch (error) {
        if (!(error instanceof TooManyTypesError)) throw error;
        // Its own message offers to raise the limit, which only the command can.
        throw new Error(
          `The files declare ${error.count} types, and a diagram takes at most ${error.limit}. Choose fewer files.`,
          { cause: error },
        );
      }
    },
  };
}

/** Each a sentence, as the notice puts them one after the other. */
function notesOf(warnings: readonly CodeWarning[]): string[] {
  const notes = warnings
    .slice(0, MAX_WARNINGS)
    .map(({ path, line, message }) => `${path}:${line}: ${message}.`);
  const more = warnings.length - notes.length;
  if (more > 0)
    notes.push(`There ${more === 1 ? 'is 1 more warning' : `are ${more} more warnings`}.`);
  return notes;
}

/** From `wasm/` of the app itself, also when the app lies below a path. */
const fetchParser: LoadParser = async ({ grammar }) => {
  const { createParser } = await import('@gravionlabs/cartouche-code');
  const [grammarBytes, runtimeBytes] = await Promise.all([
    fetchBytes(grammar),
    fetchBytes('web-tree-sitter.wasm'),
  ]);
  return createParser({ grammar: grammarBytes, runtime: runtimeBytes });
};

async function fetchBytes(file: string): Promise<Uint8Array> {
  const url = new URL(`wasm/${file}`, document.baseURI);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url.href} answered with ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
