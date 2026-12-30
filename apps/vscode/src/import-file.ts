// Importing a file of another tool, without VS Code and without I/O: which formats there are, which
// importer reads a text, and what the diagram made of it is. No kind and no format is named here.

import {
  chooseImporter,
  DiagramFormatError,
  importersOf,
  type KindRegistry,
} from '@gravionlabs/cartouche-format';
import { kindRegistry } from './kinds';

/** A format of another tool, which importers of one or more kinds read. */
export interface ImportFormat {
  readonly id: string;
  /** For menus and dialogs. */
  readonly label: string;
  /** `*` and the end of the name. */
  readonly filePatterns: readonly string[];
}

/** The formats of the importers, each once, in the order of the registry. */
export function importFormats(registry: KindRegistry = kindRegistry): readonly ImportFormat[] {
  const formats = new Map<string, ImportFormat>();
  for (const kind of registry.all()) {
    for (const { id, label, filePatterns } of kind.importers ?? []) {
      const known = formats.get(id)?.filePatterns ?? [];
      formats.set(id, { id, label, filePatterns: [...new Set([...known, ...filePatterns])] });
    }
  }
  return [...formats.values()];
}

/** The endings a file dialog filters by, without dot: of `*compose.yml` only `yml` can be said. */
export function dialogExtensions({ filePatterns }: ImportFormat): string[] {
  return [...new Set(filePatterns.map((pattern) => pattern.slice(pattern.lastIndexOf('.') + 1)))];
}

export type Import =
  | {
      /** Of the diagram file, without ending. */
      readonly name: string;
      /** That of the kind, as `.er.yaml`. */
      readonly ending: string;
      readonly yaml: string;
      /** What the user should know about the reading. */
      readonly notes: readonly string[];
    }
  /** Why there is no diagram: `file:line:column: message` where the text has a place. */
  | { readonly yaml?: undefined; readonly problem: string };

/**
 * The diagram of a file, by the rules of `cartouche convert`. With `format`, only an importer of
 * this format reads it.
 *
 * @param path of the file, as problems name it
 * @param name of the file
 */
export async function importFile(
  path: string,
  name: string,
  content: string,
  format?: ImportFormat,
  registry: KindRegistry = kindRegistry,
): Promise<Import> {
  const files = [{ name, content }];
  const found = chooseImporter(
    importersOf(files[0]!, registry).filter(
      ({ importer }) => format === undefined || importer.id === format.id,
    ),
    files,
  );
  if (!found) {
    const importer = format ? `${format.label} importer` : 'importer';
    return { problem: `${path}: There is no ${importer} for "${name}".` };
  }
  try {
    const { model, notes } = await found.importer.import(files);
    return {
      name: name.replace(/(?<=.)\.[^.]*$/, ''),
      ending: found.kind.filePatterns[0]!.slice(1),
      yaml: found.kind.serialize(model),
      notes,
    };
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    const { range, message } = error;
    const place = range ? `${path}:${range.line}:${range.column}` : path;
    return { problem: `${place}: ${message}` };
  }
}
