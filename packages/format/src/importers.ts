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

/**
 * The importers that may read the file, in the order of the registry; judged by name and content.
 *
 * @param format the `id` of the format the user chose: only its importers count, and of the name only
 *   the last ending does, so that `stack.yml` is a Compose file when the user says so
 */
export function importersOf(
  file: InputFile,
  registry: KindRegistry,
  format?: string,
): readonly KindImporter[] {
  const ambiguous = DIAGRAM.test(file.name);
  return registry.all().flatMap((kind) =>
    (kind.importers ?? [])
      .filter(({ id }) => format === undefined || id === format)
      .filter(({ filePatterns }) =>
        filePatterns.some((pattern) =>
          matchesPattern(
            file.name,
            format === undefined ? pattern : `*${pattern.slice(pattern.lastIndexOf('.'))}`,
          ),
        ),
      )
      .filter((importer) => !ambiguous || importer.accepts?.([file]) === true)
      .map((importer) => ({ kind, importer })),
  );
}

/** Whether the name is one of the pattern, in which each `*` stands for any text; case is ignored. */
function matchesPattern(name: string, pattern: string): boolean {
  const parts = pattern.split('*').map((part) => part.replace(/[.\\+?^${}()|[\]]/g, '\\$&'));
  return new RegExp(`^${parts.join('.*')}$`, 'is').test(name);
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
