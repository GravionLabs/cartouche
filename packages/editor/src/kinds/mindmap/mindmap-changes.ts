// What the canvas and the commands of a mind map change, on top of the edits of the kind.
import {
  addChild,
  addSibling,
  changeNode,
  moveNode,
  removeNode,
  type MindMap,
  type MindMapNode,
} from '@gravionlabs/cartouche-mindmap';
import type { Rect } from '@gravionlabs/cartouche-format';

/** The text of a node that was just added, which its name is typed over. */
export const NEW_TEXT = 'Topic';

export function findTopic(mindMap: MindMap, id: string): MindMapNode | undefined {
  const find = (node: MindMapNode): MindMapNode | undefined => {
    if (node.id === id) return node;
    for (const child of node.children) {
      const found = find(child);
      if (found) return found;
    }
    return undefined;
  };
  return find(mindMap.root);
}

const ids = (node: MindMapNode): readonly string[] => [node.id, ...node.children.flatMap(ids)];

/** The mind map with the added node, and its id; neither changes when nothing can be added there. */
function added(before: MindMap, diagram: MindMap): { diagram: MindMap; id?: string } {
  if (diagram === before) return { diagram };
  const old = new Set(ids(before.root));
  return { diagram, id: ids(diagram.root).find((id) => !old.has(id))! };
}

/** A new last child of the node. */
export function addTopicBelow(mindMap: MindMap, parentId: string) {
  return added(mindMap, addChild(mindMap, parentId, { text: NEW_TEXT }));
}

/** A new node right after this one; the root has none beside it. */
export function addTopicBeside(mindMap: MindMap, id: string) {
  return added(mindMap, addSibling(mindMap, id, 'after', { text: NEW_TEXT }));
}

/**
 * The node with the typed text. A text of white space only is not taken, and neither is the one the
 * node has, as a field gives it: with line breaks of `\n` only.
 */
export function renameTopic(mindMap: MindMap, id: string, typed: string): MindMap {
  const node = findTopic(mindMap, id);
  const text = typed.trim();
  if (!node || !text || typed === node.text.replace(/\r\n?/g, '\n')) return mindMap;
  return changeNode(mindMap, id, { text });
}

/** The mind map without these nodes and their branches; the root stays. */
export function removeTopics(mindMap: MindMap, selected: readonly string[]): MindMap {
  return selected.reduce(removeNode, mindMap);
}

export const topicCount = (mindMap: MindMap): number => ids(mindMap.root).length;

/** The ids of all nodes below this one; none for an unknown id. */
export const idsBelow = (mindMap: MindMap, id: string): readonly string[] =>
  findTopic(mindMap, id)?.children.flatMap(ids) ?? [];

/** The ids of the nodes above this one, the root first. */
export function ancestorsOf(mindMap: MindMap, id: string): readonly string[] {
  const parent = parentOf(mindMap.root, id);
  return parent ? [...ancestorsOf(mindMap, parent.id), parent.id] : [];
}

/** Where the layout puts the topics, which says on which side of the central one they lie. */
type Places = ReadonlyMap<string, Rect>;

export type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const middleX = ({ x, width }: Rect) => x + width / 2;
const middleY = ({ y, height }: Rect) => y + height / 2;

export function parentOf(node: MindMapNode, id: string): MindMapNode | undefined {
  if (node.children.some((child) => child.id === id)) return node;
  for (const child of node.children) {
    const found = parentOf(child, id);
    if (found) return found;
  }
  return undefined;
}

const sideOf = (mindMap: MindMap, places: Places, id: string): 'left' | 'right' =>
  middleX(places.get(id)!) < middleX(places.get(mindMap.root.id)!) ? 'left' : 'right';

/** The children of the parent that lie on the same side as the topic, from top to bottom. */
function column(mindMap: MindMap, places: Places, parent: MindMapNode, id: string) {
  const side = sideOf(mindMap, places, id);
  return parent.children.filter((child) => sideOf(mindMap, places, child.id) === side);
}

/**
 * The topic an arrow leads to, as the topics lie: towards the central one the parent, away from it
 * the child nearest in height, up and down the sibling above or below on the same side. Nothing when
 * there is none that way.
 */
export function stepFrom(
  mindMap: MindMap,
  places: Places,
  id: string,
  direction: Direction,
): string | undefined {
  const node = findTopic(mindMap, id);
  if (!node) return undefined;
  const parent = parentOf(mindMap.root, id);
  if (direction === 'ArrowUp' || direction === 'ArrowDown') {
    if (!parent) return undefined;
    const siblings = column(mindMap, places, parent, id);
    const at = siblings.indexOf(node);
    return siblings[at + (direction === 'ArrowUp' ? -1 : 1)]?.id;
  }
  const way = direction === 'ArrowLeft' ? 'left' : 'right';
  if (parent && way !== sideOf(mindMap, places, id)) return parent.id;
  // Those of a folded node have no place.
  const shown = node.children.filter((child) => places.has(child.id));
  const children = parent
    ? shown
    : shown.filter((child) => sideOf(mindMap, places, child.id) === way);
  const height = middleY(places.get(id)!);
  const off = (child: MindMapNode) => Math.abs(middleY(places.get(child.id)!) - height);
  return [...children].sort((a, b) => off(a) - off(b))[0]?.id;
}

/**
 * The topic to select once these are removed: the sibling below the first of them on its side, else
 * the one above, else the parent. Nothing when none of them can be removed.
 */
export function neighbourOf(
  mindMap: MindMap,
  places: Places,
  removed: readonly string[],
): string | undefined {
  // In the order of the tree, so that no topic above the first one is removed.
  const first = ids(mindMap.root).find((id) => id !== mindMap.root.id && removed.includes(id));
  if (first === undefined) return undefined;
  const parent = parentOf(mindMap.root, first)!;
  const siblings = column(mindMap, places, parent, first);
  const at = siblings.findIndex((child) => child.id === first);
  const stays = (child: MindMapNode) => !removed.includes(child.id);
  const next = siblings.slice(at + 1).find(stays) ?? siblings.slice(0, at).reverse().find(stays);
  return (next ?? parent).id;
}

/** A way to move a topic without the pointer: among its siblings, or one level out or in. */
export type Move = 'up' | 'down' | 'out' | 'in';

/** Towards the central topic is out, away from it is in, on whichever side the topic lies. */
export function moveOf(mindMap: MindMap, places: Places, id: string, direction: Direction): Move {
  if (direction === 'ArrowUp') return 'up';
  if (direction === 'ArrowDown') return 'down';
  const way = direction === 'ArrowLeft' ? 'left' : 'right';
  return way === sideOf(mindMap, places, id) ? 'in' : 'out';
}

/**
 * The mind map with the topic and its branch moved: up or down by one among its siblings, out to
 * right after its parent, or in as the last child of the sibling above it on its side. The mind map
 * itself where that cannot be done.
 */
export function shiftTopic(mindMap: MindMap, places: Places, id: string, move: Move): MindMap {
  const parent = parentOf(mindMap.root, id);
  if (!parent) return mindMap;
  const at = parent.children.findIndex((child) => child.id === id);
  if (move === 'up') return moveNode(mindMap, id, parent.id, at - 1);
  if (move === 'down') return moveNode(mindMap, id, parent.id, at + 1);
  if (move === 'in') {
    const siblings = column(mindMap, places, parent, id);
    const above = siblings[siblings.findIndex((child) => child.id === id) - 1];
    return above ? moveNode(mindMap, id, above.id) : mindMap;
  }
  const above = parentOf(mindMap.root, parent.id);
  if (!above) return mindMap;
  const after = above.children.findIndex((child) => child.id === parent.id) + 1;
  return moveNode(mindMap, id, above.id, after);
}

/** The topic among these that lies in no other of them; nothing when there are several. */
export function draggedTopic(mindMap: MindMap, chosen: readonly string[]): string | undefined {
  const outer = chosen.filter((id) => {
    for (let at = parentOf(mindMap.root, id); at; at = parentOf(mindMap.root, at.id)) {
      if (chosen.includes(at.id)) return false;
    }
    return true;
  });
  return outer.length === 1 ? outer[0] : undefined;
}
