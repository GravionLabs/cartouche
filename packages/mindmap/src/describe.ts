import { count, sentence } from '@gravionlabs/cartouche-drawing';
import type { MindMap, MindMapNode } from './model';

const topicsBelow = ({ children }: MindMapNode): number =>
  children.reduce((sum, child) => sum + 1 + topicsBelow(child), 0);

/** What the map shows, in one sentence: every topic below the root, and the branches they are in. */
export function describeMindMap({ root }: MindMap): string {
  return (
    sentence(
      [count(topicsBelow(root), 'topic')],
      count(root.children.length, 'branch', 'branches'),
    ) ?? 'A mind map with only its topic in the middle.'
  );
}
