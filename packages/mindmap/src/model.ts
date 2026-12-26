// The model of a mind map; docs/specs/mindmap-format.md describes its file (ADR 0018). The tree is
// nested: there are no positions and no relations, and which branches are folded belongs to the view.

import type { NodeColor } from '@gravionlabs/cartouche-format';

export const MIND_MAP_KIND = 'mindmap';

/** The version of the format that is written (ADR 0002, rule 3). */
export const MIND_MAP_VERSION = 1;

export interface MindMap {
  readonly kind: typeof MIND_MAP_KIND;
  readonly version: typeof MIND_MAP_VERSION;
  readonly name: string;
  readonly description?: string;
  /** The topic in the middle; there is exactly one. */
  readonly root: MindMapNode;
}

export interface MindMapNode {
  /** Unique in the whole document. */
  readonly id: string;
  readonly text: string;
  readonly color?: NodeColor;
  /** In their order; always set here, the file leaves out an empty list. */
  readonly children: readonly MindMapNode[];
}
