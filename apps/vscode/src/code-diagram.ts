// "Class Diagram from Code…" without VS Code: what of a selection is read, what the diagram is called
// and what is said about it. The diagram itself is decided in `@gravionlabs/cartouche-code`.

import {
  type CodeFile,
  type CodeWarning,
  findSources,
  type FolderEntry,
  importCode,
  type LoadParser,
  TooManyTypesError,
} from '@gravionlabs/cartouche-code';
import { serializeClassDiagram } from '@gravionlabs/cartouche-uml';

/** The file system as far as reading code needs it; a path is one as `list` gives it. */
export interface CodeFiles {
  list(folder: string): Promise<readonly FolderEntry[]>;
  read(path: string): Promise<Uint8Array>;
}

/** One file or folder that was chosen. */
export interface Selected {
  readonly path: string;
  readonly name: string;
  readonly directory: boolean;
}

export type CodeDiagram = {
  /** Of the diagram and its file. */
  readonly name: string;
  /** `path:line: message`, each one line. */
  readonly warnings: readonly string[];
} & (
  | { readonly yaml: string }
  /** Why there is no diagram. */
  | { readonly yaml?: undefined; readonly problem: string }
);

/** The name of the first of a selection: of a folder, or of a file without its ending. */
export function diagramName({ name, directory }: Selected): string {
  // The root of a drive has no name.
  return (directory ? name : name.replace(/(?<=.)\.[^.]*$/, '')) || 'Code';
}

/**
 * The class diagram of the chosen files and of the source files below the chosen folders, with the
 * walk and the limits of `cartouche import`.
 *
 * @param checkpoint awaited before each step; what it throws ends the reading
 * @throws when a chosen file or folder cannot be read
 */
export async function diagramFromSelection(
  selection: readonly Selected[],
  files: CodeFiles,
  loadParser: LoadParser,
  checkpoint: () => Promise<void> = async () => {},
): Promise<CodeDiagram> {
  const name = selection[0] ? diagramName(selection[0]) : 'Code';
  const named = selection.filter(({ directory }) => !directory).map(({ path }) => path);
  const folders = selection.filter(({ directory }) => directory).map(({ path }) => path);
  // The walk takes what is thrown below a chosen folder for a folder that cannot be read.
  let ended: { readonly error: unknown } | undefined;
  const found = await findSources(folders, async (folder) => {
    try {
      await checkpoint();
    } catch (error) {
      ended = { error };
      throw error;
    }
    return files.list(folder);
  });
  if (ended) throw ended.error;

  const sources: CodeFile[] = [];
  const warnings: CodeWarning[] = [...found.warnings];
  const decoder = new TextDecoder();
  // A file that is chosen and lies in a chosen folder is read once.
  for (const path of new Set([...named, ...found.paths])) {
    await checkpoint();
    try {
      sources.push({ path, content: decoder.decode(await files.read(path)) });
    } catch (error) {
      if (named.includes(path)) throw error;
      warnings.push({ path, line: 1, message: 'The file is left out: it cannot be read' });
    }
  }

  const lines = (all: readonly CodeWarning[]) =>
    all.map(({ path, line, message }) => `${path}:${line}: ${message}`.replaceAll(/[\r\n]+/g, ' '));
  let imported;
  try {
    imported = await importCode(sources, { name, beforeFile: checkpoint }, loadParser);
  } catch (error) {
    if (!(error instanceof TooManyTypesError)) throw error;
    // Not the message of the error: there is no limit to raise here.
    const { count, limit } = error;
    const problem = `The files declare ${count} types, and a diagram takes at most ${limit}. Choose fewer files or folders.`;
    return { name, warnings: lines(warnings), problem };
  }
  const all = lines([...warnings, ...imported.warnings]);
  if (imported.diagram.classes.length === 0) {
    return { name, warnings: all, problem: 'No type was found in the C# code.' };
  }
  return { name, warnings: all, yaml: serializeClassDiagram(imported.diagram) };
}
