// Two states of a mind map in one drawing: the new tree with what was removed put back under the
// parent it had, then laid out as any map.

import type { SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, type Mark, merge } from '@gravionlabs/cartouche-drawing';
import { branchColors } from './color';
import { diffMindMaps, topics } from './diff';
import type { MindMap, MindMapNode } from './model';
import { drawMindMap, renderMindMapSvg } from './svg';

/** The {@link DiagramKind.diffSvg} of mind maps. */
export function renderMindMapDiffSvg(from: MindMap, to: MindMap, options: SvgOptions = {}): string {
  const diff = diffMindMaps(from, to);
  if (diff.changes.length === 0) return renderMindMapSvg(to, options);
  const { map, marks } = together(from, to, diff.changes);
  // A removed branch must not shift the colors that the branches of the new map have by their place.
  const colors = new Map([...branchColors(from), ...branchColors(to)]);
  return drawMindMap(map, options, colors, { marks, now: to, summary: changeSummary(diff) });
}

/** The new map with what was removed, and the mark of every topic that has one. */
function together(
  from: MindMap,
  to: MindMap,
  changes: ReturnType<typeof diffMindMaps>['changes'],
): { map: MindMap; marks: ReadonlyMap<object, Mark> } {
  const marks = new Map<object, Mark>();
  const marked = new Map(changes.flatMap(({ id, change }) => (id ? [[id, change]] : [])));
  const old = new Map(topics(from).map(({ node }) => [node.id, node]));
  const isRemoved = ({ id }: MindMapNode) => marked.get(id) === 'removed';

  /** A removed topic with the removed ones below it; what is left of its branch stands elsewhere. */
  const ghost = (node: MindMapNode): MindMapNode => {
    const back = { ...node, children: node.children.filter(isRemoved).map(ghost) };
    marks.set(back, 'removed');
    return back;
  };

  /** A topic of the new map with what was removed from below it, and `last` after all. */
  const withRemoved = (node: MindMapNode, last: readonly MindMapNode[] = []): MindMapNode => {
    const now = node.children.map((child) => withRemoved(child));
    const stays = new Map(now.map((child) => [child.id, child]));
    const before = old.get(node.id)?.children ?? [];
    const children = merge(
      now,
      before,
      (child) => stays.get(child.id),
      (child) => (isRemoved(child) ? ghost(child) : undefined),
    );
    const result = { ...node, children: [...children, ...last] };
    const mark = marked.get(node.id);
    if (mark) marks.set(result, mark);
    return result;
  };

  // The old root has no parent to go back under: it goes below the new one.
  const root = withRemoved(to.root, isRemoved(from.root) ? [ghost(from.root)] : []);
  return { map: { ...to, root }, marks };
}
