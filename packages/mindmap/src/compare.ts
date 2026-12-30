// Two states of a mind map in one drawing: the new tree with what was removed put back under the
// parent it had, then laid out as any map.

import { annotationIds, type SvgOptions } from '@gravionlabs/cartouche-format';
import { changeSummary, type Mark, merge, mergeAnnotations } from '@gravionlabs/cartouche-drawing';
import { branchColors } from './color';
import { diffMindMaps, topics } from './diff';
import type { MindMap, MindMapNode } from './model';
import { drawMindMap, renderMindMapSvg } from './svg';
import { allIds } from './tree';

/** The {@link DiagramKind.diffSvg} of mind maps. */
export function renderMindMapDiffSvg(from: MindMap, to: MindMap, options: SvgOptions = {}): string {
  const diff = diffMindMaps(from, to);
  if (diff.changes.length === 0) return renderMindMapSvg(to, options);
  const { map, marks, renamed } = together(from, to, diff.changes);
  // A removed branch must not shift the colors that the branches of the new map have by their place.
  const colors = new Map([...branchColors(from), ...branchColors(to)]);
  for (const [id, name] of renamed) {
    const color = colors.get(id);
    if (color) colors.set(name, color);
  }
  return drawMindMap(map, options, colors, { marks, now: to, summary: changeSummary(diff) });
}

/**
 * The new map with what was removed, and the mark of every topic that has one. `renamed` has the new
 * ids of the removed topics whose own a note or frame of the new map has or names.
 */
function together(
  from: MindMap,
  to: MindMap,
  changes: ReturnType<typeof diffMindMaps>['changes'],
): {
  map: MindMap;
  marks: ReadonlyMap<object, Mark>;
  renamed: ReadonlyMap<string, string>;
} {
  const marks = new Map<object, Mark>();
  // Of the topics: a note or frame of the old map may have the id of a topic of the new one.
  const marked = new Map(
    changes.flatMap(({ element, id, change }) => (element === 'topic' && id ? [[id, change]] : [])),
  );
  const old = new Map(topics(from).map(({ node }) => [node.id, node]));
  const isRemoved = ({ id }: MindMapNode) => marked.get(id) === 'removed';

  // What is put back must not give the id in a note or frame a meaning.
  const named = new Set(annotationIds(to));
  const taken = new Set([...named, ...allIds(from.root), ...allIds(to.root)]);
  const renamed = new Map<string, string>();
  const free = (id: string): string => {
    let next = id;
    while (taken.has(next)) next += '~';
    taken.add(next);
    return next;
  };
  const idOf = (id: string): string => {
    if (!named.has(id)) return id;
    const next = free(id);
    renamed.set(id, next);
    return next;
  };

  /** A removed topic with the removed ones below it; what is left of its branch stands elsewhere. */
  const ghost = (node: MindMapNode): MindMapNode => {
    const back = {
      ...node,
      id: idOf(node.id),
      children: node.children.filter(isRemoved).map(ghost),
    };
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
  const merged = mergeAnnotations(from.annotations ?? [], to.annotations ?? [], {
    idOf: free,
    targetOf: (id) => (old.has(id) ? (renamed.get(id) ?? id) : undefined),
  });
  for (const [annotation, mark] of merged.marks) marks.set(annotation, mark);
  const { annotations } = merged;
  const map = { ...to, root, ...(annotations.length > 0 && { annotations }) };
  return { map, marks, renamed };
}
