/** What `cartouche export` can write, as `--to` names it. */
export const TARGETS = ['svg', 'png', 'mermaid', 'plantuml', 'md', 'json'] as const;
export type Target = (typeof TARGETS)[number];

/** What `cartouche convert` can write: the two forms of a document (ADR 0005). */
export const FORMS = ['yaml', 'json'] as const;
export type Form = (typeof FORMS)[number];

/** The name of a file without its ending and the `.uml`, `.er`, `.c4`, `.mindmap`, `.flow` or `.dfd` before it. */
export const baseNameOf = (fileName: string): string =>
  fileName.replace(/(\.(uml|er|c4|mindmap|flow|dfd))?\.[^.]*$/, '');
