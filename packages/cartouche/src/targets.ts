/** What `cartouche export` can write, as `--to` names it. */
export const TARGETS = ['svg', 'png', 'mermaid', 'md', 'json'] as const;
export type Target = (typeof TARGETS)[number];

/** What `cartouche convert` can write: the two forms of a document (ADR 0005). */
export const FORMS = ['yaml', 'json'] as const;
export type Form = (typeof FORMS)[number];
