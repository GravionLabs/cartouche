/** What `cartouche export` can write, as `--to` names it. */
export const TARGETS = ['svg', 'png', 'mermaid', 'md'] as const;
export type Target = (typeof TARGETS)[number];
