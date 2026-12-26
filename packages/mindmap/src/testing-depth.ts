// Mind maps of a chosen depth, for the specs of the limit.

import { MIND_MAP_KIND, MIND_MAP_VERSION, type MindMap, type MindMapNode } from './model';

/** The levels of branches below the root that fit into `YAML_LIMITS.maxDepth`. */
export const MAX_BRANCH_LEVELS = 49;

/** A mind map that is one chain of branches, this many levels below the root. */
export function chain(levels: number): MindMap {
  let node: MindMapNode = { id: `n${levels}`, text: 't', children: [] };
  for (let level = levels - 1; level >= 0; level -= 1) {
    node = { id: `n${level}`, text: 't', children: [node] };
  }
  return { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A', root: node };
}
