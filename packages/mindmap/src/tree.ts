// What the edits and the clipboard need of the tree of a mind map.

import { annotationIds } from '@gravionlabs/cartouche-format';
import { MAX_BRANCH_LEVELS, type MindMap, type MindMapNode } from './model';

export interface Found {
  readonly node: MindMapNode;
  /** None for the node the search started at. */
  readonly parent?: MindMapNode;
  /** The levels below the node the search started at. */
  readonly level: number;
}

/** The node with this id in the branch of `from`. */
export function findNode(from: MindMapNode, id: string, level = 0): Found | undefined {
  if (from.id === id) return { node: from, level };
  for (const child of from.children) {
    const found = findNode(child, id, level + 1);
    if (found) return found.parent ? found : { ...found, parent: from };
  }
  return undefined;
}

/** The levels of branches below the node; 0 for one without children. */
export const height = (node: MindMapNode): number =>
  node.children.reduce((most, child) => Math.max(most, height(child) + 1), 0);

/** Whether a branch of this height can be a child of the node, which was searched from the root. */
export const canHold = ({ level }: Found, branchHeight: number): boolean =>
  level + 1 + branchHeight <= MAX_BRANCH_LEVELS;

/** Whether a node can be put at this index into a list of this length. */
export const isPlace = (place: number, length: number): boolean =>
  Number.isInteger(place) && place >= 0 && place <= length;

export const insertAt = (
  children: readonly MindMapNode[],
  place: number,
  ...added: readonly MindMapNode[]
): readonly MindMapNode[] => [...children.slice(0, place), ...added, ...children.slice(place)];

/** The tree with other children of one node; what is not above that node stays the same object. */
export function withChildren(
  node: MindMapNode,
  id: string,
  change: (children: readonly MindMapNode[]) => readonly MindMapNode[],
): MindMapNode {
  if (node.id === id) return { ...node, children: change(node.children) };
  const children = node.children.map((child) => withChildren(child, id, change));
  return children.every((child, i) => child === node.children[i]) ? node : { ...node, children };
}

/** The tree without the branch of this id; the tree itself for the id of its root or of none. */
export function withoutNode(root: MindMapNode, id: string): MindMapNode {
  const parent = findNode(root, id)?.parent;
  if (!parent) return root;
  return withChildren(root, parent.id, (children) => children.filter((child) => child.id !== id));
}

/** The ids of the node and of all below it. */
export function allIds(node: MindMapNode, ids = new Set<string>()): Set<string> {
  ids.add(node.id);
  for (const child of node.children) allIds(child, ids);
  return ids;
}

/**
 * The ids that no new node may get: those of the nodes, and those the notes and frames have or name,
 * so that a new node does not become the target of one.
 */
export const takenIds = (mindMap: MindMap): Set<string> =>
  allIds(mindMap.root, new Set(annotationIds(mindMap)));

/** An id from a text that is not among `taken`: `base`, or `base-2`, `base-3` and so on. */
export function newId(taken: ReadonlySet<string>, text: string): string {
  const base = slug(text) || 'node';
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** A text as part of an id: lower case, letters and digits of any script, words joined by `-`. */
const slug = (text: string): string =>
  text
    .normalize('NFKD')
    // The accents that NFKD splits off Latin, Greek and Cyrillic letters.
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
