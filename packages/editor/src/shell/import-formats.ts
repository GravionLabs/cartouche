import type { DiagramEditorKind, ImportFormat } from '../documents/editor-kind';

/**
 * The formats the kinds read, in alphabetical order. A format that several kinds read is there once,
 * with the patterns of all of them.
 */
export function importFormats(kinds: readonly DiagramEditorKind[]): readonly ImportFormat[] {
  const patterns = new Map<string, Set<string>>();
  for (const { imports = [] } of kinds) {
    for (const format of imports) {
      const known = patterns.get(format.label) ?? new Set<string>();
      patterns.set(format.label, known);
      for (const pattern of format.patterns) known.add(pattern);
    }
  }
  return [...patterns]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([label, of]) => ({ label, patterns: [...of] }));
}

/** The patterns of all the formats a kind reads. */
export function importPatterns({ imports = [] }: DiagramEditorKind): readonly string[] {
  return imports.flatMap(({ patterns }) => patterns);
}

/** The endings of a format as a user reads them, such as `.mmd, .mermaid`. */
export function endings({ patterns }: ImportFormat): string {
  return patterns.map((pattern) => pattern.replace(/^\*/, '')).join(', ');
}
