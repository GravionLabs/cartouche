// Taking branches of a mind map over into the same or another one, as pure functions.

import type { PastedPart } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';
import { MAX_BRANCH_LEVELS, MIND_MAP_KIND, MIND_MAP_VERSION } from './model';
import {
  allIds,
  canHold,
  findNode,
  height,
  insertAt,
  isPlace,
  newId,
  takenIds,
  withChildren,
} from './tree';

/**
 * The branches of the selected nodes as a mind map of their own, or `undefined` when there are none.
 * Its root only holds them: they are its children, in the order of the file. A selected node inside
 * a selected branch comes with that branch. The root can be copied like any node, unless the tree
 * below it is so deep that it could not be pasted anywhere.
 */
export function copyMindMapBranches(mindMap: MindMap, ids: readonly string[]): MindMap | undefined {
  const selected = new Set(ids);
  const branches: MindMapNode[] = [];
  const visit = (node: MindMapNode) => {
    if (!selected.has(node.id)) node.children.forEach(visit);
    else if (height(node) < MAX_BRANCH_LEVELS) branches.push(node);
  };
  visit(mindMap.root);
  if (branches.length === 0) return undefined;

  const taken = new Set<string>();
  for (const branch of branches) allIds(branch, taken);
  return {
    kind: MIND_MAP_KIND,
    version: MIND_MAP_VERSION,
    name: mindMap.name,
    root: { id: newId(taken, 'copy'), text: mindMap.name, children: branches },
  };
}

/**
 * The branches of `copy`, the children of its root, added below `parentId` under new ids, at `place`
 * among its children or after them. `ids` are those of all added nodes, in the order of the file.
 * Nothing is added when the parent or the place does not exist or one of the branches would be
 * deeper than `MAX_BRANCH_LEVELS`.
 */
export function pasteMindMapBranches(
  mindMap: MindMap,
  copy: MindMap,
  parentId: string = mindMap.root.id,
  place?: number,
): PastedPart<MindMap> {
  const nothing = { diagram: mindMap, ids: [], idOf: new Map() };
  const branches = copy.root.children;
  const target = findNode(mindMap.root, parentId);
  if (!target || branches.length === 0) return nothing;
  if (!branches.every((branch) => canHold(target, height(branch)))) return nothing;
  const at = place ?? target.node.children.length;
  if (!isPlace(at, target.node.children.length)) return nothing;

  const taken = takenIds(mindMap);
  const idOf = new Map<string, string>();
  const renamed = (node: MindMapNode): MindMapNode => {
    const id = newId(taken, node.text);
    taken.add(id);
    idOf.set(node.id, id);
    return { ...node, id, children: node.children.map(renamed) };
  };
  const added = branches.map(renamed);
  const root = withChildren(mindMap.root, parentId, (children) => insertAt(children, at, ...added));
  return { diagram: { ...mindMap, root }, ids: [...idOf.values()], idOf };
}
