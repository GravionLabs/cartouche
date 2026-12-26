// The changes of a mind map as pure functions. Each returns a new mind map and leaves its input
// unchanged; when nothing changes, e.g. for an unknown id, it returns the mind map it got. None
// makes a mind map that the reader refuses: a text is never empty, a color is one of the format, and
// no branch gets deeper than `MAX_BRANCH_LEVELS`. The root stays: it is not removed or moved, and it
// has no sibling.
//
// A place is the index among the children of a node, from 0 to their number; without one the node is
// the last child. A place outside of this changes nothing.

import { isNodeColor } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';
import {
  allIds,
  canHold,
  findNode,
  height,
  insertAt,
  isPlace,
  newId,
  withChildren,
  withoutNode,
} from './tree';

/** A node to add; it gets an id from its text and has no children. */
export type NewNode = Pick<MindMapNode, 'text' | 'color'>;

/** Fields to set; `color` set to `undefined` is removed, a text that is empty is not taken. */
export interface NodeChanges {
  readonly text?: string | undefined;
  readonly color?: MindMapNode['color'] | undefined;
}

export type Side = 'before' | 'after';

export function addChild(
  mindMap: MindMap,
  parentId: string,
  fields: NewNode,
  place?: number,
): MindMap {
  const found = findNode(mindMap.root, parentId);
  if (!found || !fields.text || !canHold(found, 0)) return mindMap;
  const at = place ?? found.node.children.length;
  if (!isPlace(at, found.node.children.length)) return mindMap;
  const added = changed(
    { id: newId(allIds(mindMap.root), fields.text), text: '', children: [] },
    fields,
  );
  const root = withChildren(mindMap.root, parentId, (children) => insertAt(children, at, added));
  return { ...mindMap, root };
}

export function addSibling(mindMap: MindMap, id: string, side: Side, fields: NewNode): MindMap {
  const parent = findNode(mindMap.root, id)?.parent;
  if (!parent) return mindMap;
  const index = parent.children.findIndex((child) => child.id === id);
  return addChild(mindMap, parent.id, fields, side === 'before' ? index : index + 1);
}

export function changeNode(mindMap: MindMap, id: string, changes: NodeChanges): MindMap {
  const found = findNode(mindMap.root, id);
  if (!found) return mindMap;
  const node = changed(found.node, changes);
  if (node === found.node) return mindMap;
  if (!found.parent) return { ...mindMap, root: node };
  const root = withChildren(mindMap.root, found.parent.id, (children) =>
    children.map((child) => (child === found.node ? node : child)),
  );
  return { ...mindMap, root };
}

/**
 * Moves the node with its branch below `parentId`, which must not lie in that branch. `place` counts
 * among the children of the new parent without the moved node.
 */
export function moveNode(mindMap: MindMap, id: string, parentId: string, place?: number): MindMap {
  const found = findNode(mindMap.root, id);
  if (!found?.parent || findNode(found.node, parentId)) return mindMap;
  const target = findNode(mindMap.root, parentId);
  if (!target || !canHold(target, height(found.node))) return mindMap;
  const others = target.node.children.filter((child) => child !== found.node);
  const at = place ?? others.length;
  if (!isPlace(at, others.length)) return mindMap;
  const stays = target.node === found.parent && found.parent.children[at] === found.node;
  if (stays) return mindMap;
  const root = withChildren(withoutNode(mindMap.root, id), parentId, (children) =>
    insertAt(children, at, found.node),
  );
  return { ...mindMap, root };
}

/** Removes the node with its branch. */
export function removeNode(mindMap: MindMap, id: string): MindMap {
  const root = withoutNode(mindMap.root, id);
  return root === mindMap.root ? mindMap : { ...mindMap, root };
}

/**
 * The node with the changes, in the form the reader gives it: a color is unset rather than empty.
 * The node itself when that changes nothing.
 */
function changed(node: MindMapNode, changes: NodeChanges): MindMapNode {
  const text = changes.text || node.text;
  let color = node.color;
  if ('color' in changes) {
    // What is no color of the format is not taken.
    if (!changes.color) color = undefined;
    else if (isNodeColor(changes.color)) color = changes.color;
  }
  if (text === node.text && color === node.color) return node;
  const { color: _, ...rest } = node;
  return { ...rest, text, ...(color ? { color } : {}) };
}
