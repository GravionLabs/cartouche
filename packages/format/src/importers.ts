// Which importer reads a file of another tool. The command `cartouche` and the VS Code extension
// choose by these rules.

import type { DiagramKind, Importer, InputFile } from './kind';
import type { KindRegistry } from './registry';

/** The endings that a diagram can have as well, so that the content decides. */
const DIAGRAM = /\.(ya?ml|json)$/i;

export interface KindImporter {
  readonly kind: DiagramKind<unknown>;
  readonly importer: Importer<unknown>;
}

/** The importers that may read the file, in the order of the registry; judged by name and content. */
export function importersOf(file: InputFile, registry: KindRegistry): readonly KindImporter[] {
  const lower = file.name.toLowerCase();
  const ambiguous = DIAGRAM.test(file.name);
  return registry.all().flatMap((kind) =>
    (kind.importers ?? [])
      // A pattern is `*` and an ending.
      .filter(({ filePatterns }) =>
        filePatterns.some((pattern) => lower.endsWith(pattern.slice(1))),
      )
      .filter((importer) => !ambiguous || importer.accepts?.([file]) === true)
      .map((importer) => ({ kind, importer })),
  );
}

/**
 * The one of `candidates` that reads the files: the content tells apart importers of files with the
 * same names; else the first says why not.
 */
export function chooseImporter(
  candidates: readonly KindImporter[],
  files: readonly InputFile[],
): KindImporter | undefined {
  return candidates.find(({ importer }) => importer.accepts?.(files) === true) ?? candidates[0];
}
