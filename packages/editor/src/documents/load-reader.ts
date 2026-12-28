import { schemaLineOf } from '@gravionlabs/cartouche-format/schema-line';
import type { DiagramEditorKind } from './editor-kind';

/** A chunk did not arrive; trying again may work. */
export class ChunkError extends Error {
  constructor(cause: unknown) {
    super('A part of the editor could not be loaded. Check your connection and try again.', {
      cause,
    });
  }
}

/** The result of a lazy `import()`, or a {@link ChunkError}. */
export async function loadChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.error(error);
    throw new ChunkError(error);
  }
}

/**
 * Loads what is needed to read a file of any of the kinds, as only its content says which it is.
 * The function returned reads a text, and says which editor the model belongs to.
 */
export async function loadReader(editors: readonly DiagramEditorKind[]) {
  const [{ createKindRegistry, locatePath, openDocument }, ...modules] = await loadChunk(() =>
    Promise.all([import('./read-document'), ...editors.map((editor) => editor.load())]),
  );
  const registry = createKindRegistry(modules.map(({ kind }) => kind));
  const read = (text: string) => {
    const { kind, model, notes } = openDocument(text, registry);
    const at = modules.findIndex((module) => module.kind === kind);
    const schemaLine = schemaLineOf(text);
    return { editor: editors[at]!, module: modules[at]!, model, notes, schemaLine };
  };
  return Object.assign(read, { locate: locatePath });
}
