// What differs between two mind maps. Topics are matched by their id, wherever in the tree they are.
// Notes and frames follow them.
// A mind map has no positions; what a topic has is its parent and its place among its siblings.

import type {
  DiagramDiff,
  DiffOptions,
  ElementChange,
  FieldChange,
} from '@gravionlabs/cartouche-format';
import {
  changed,
  diffAnnotations,
  fieldChanges,
  pair,
  reordered,
} from '@gravionlabs/cartouche-drawing';
import type { MindMap, MindMapNode } from './model';

/** A topic with where it stands in its tree. */
export interface Placed {
  readonly node: MindMapNode;
  /** None for the root. */
  readonly parent?: MindMapNode;
  /** Its index among the children of its parent. */
  readonly index: number;
}

/** Every topic of the map, each before those below it. */
export function topics({ root }: MindMap): Placed[] {
  const found: Placed[] = [];
  const walk = (here: Placed) => {
    found.push(here);
    here.node.children.forEach((node, index) => walk({ node, parent: here.node, index }));
  };
  walk({ node: root, index: 0 });
  return found;
}

/** The {@link DiagramKind.diff} of mind maps, which have no positions. */
export function diffMindMaps(from: MindMap, to: MindMap, options?: DiffOptions): DiagramDiff {
  const header = ({ name, description }: MindMap) => ({ name, description });
  const now = topics(to);
  const { removed, added, kept } = pair(topics(from), now, ({ node }) => node.id);
  const before = new Map(kept.map(([old, next]) => [next, old]));
  const order = reorderedTopics(kept);
  const whole = (change: 'added' | 'removed', { node }: Placed): ElementChange => ({
    change,
    element: 'topic',
    name: node.text,
    id: node.id,
  });
  const annotations = diffAnnotations(from.annotations ?? [], to.annotations ?? [], options);
  return {
    changes: [
      ...changed('diagram', to.name, undefined, fieldChanges(header(from), header(to))),
      ...removed.map((topic) => whole('removed', topic)),
      ...added.map((topic) => whole('added', topic)),
      // In the order of the new map.
      ...now.flatMap((topic) => {
        const old = before.get(topic);
        if (!old) return [];
        return changed('topic', topic.node.text, topic.node.id, [
          ...fieldChanges(topicFields(old), topicFields(topic)),
          ...(order.get(topic) ?? []),
        ]);
      }),
      ...annotations.changes,
    ],
    positionsChanged: annotations.positionsChanged,
  };
}

/** A topic that moved takes its branch along: only its own `parent` differs. */
const topicFields = ({ node, parent }: Placed) => ({
  text: node.text,
  color: node.color,
  parent: parent?.id,
});

/** The `order` field of each topic that changed its place among the siblings it still has. */
function reorderedTopics(
  kept: readonly (readonly [Placed, Placed])[],
): ReadonlyMap<Placed, readonly FieldChange[]> {
  const families = new Map<string, (readonly [Placed, Placed])[]>();
  for (const [old, now] of kept) {
    const parent = now.parent?.id;
    if (parent === undefined || old.parent?.id !== parent) continue;
    const family = families.get(parent);
    if (family) family.push([old, now]);
    else families.set(parent, [[old, now]]);
  }
  const order = new Map<Placed, readonly FieldChange[]>();
  for (const family of families.values()) {
    family.sort(([a], [b]) => a.index - b.index);
    const changes = reordered(
      family.map(([old, now]) => [old.index, now.index]),
      family.map(([, now]) => now.node.text),
    );
    for (const [i, change] of changes) order.set(family[i]![1], change);
  }
  return order;
}
