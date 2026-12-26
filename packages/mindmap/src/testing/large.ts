// A large mind map for the benchmarks, the same on every run.

import { MIND_MAP_KIND, MIND_MAP_VERSION, type MindMap, type MindMapNode } from '../model';

/**
 * A map of `count` nodes, the root included: eight branches below the root, then five below each
 * node, filled level by level. Every fifth text is long and every seventh has two lines.
 */
export function largeMindMap(count: number): MindMap {
  const childrenOf = (index: number): number[] => {
    const first = index === 0 ? 1 : 9 + (index - 1) * 5;
    const many = index === 0 ? 8 : 5;
    return Array.from({ length: many }, (_, i) => first + i).filter((child) => child < count);
  };
  const node = (index: number): MindMapNode => ({
    id: `n${index}`,
    text:
      index % 5 === 0
        ? `Topic ${index} with a text that is long enough to be broken into lines`
        : index % 7 === 0
          ? `Topic ${index}\nsecond line`
          : `Topic ${index}`,
    children: childrenOf(index).map(node),
  });
  return { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'Large', root: node(0) };
}
