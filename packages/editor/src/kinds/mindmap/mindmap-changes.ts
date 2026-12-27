// What the canvas and the commands of a mind map change, on top of the edits of the kind.
import {
  addChild,
  addSibling,
  changeNode,
  removeNode,
  type MindMap,
  type MindMapNode,
} from '@gravionlabs/cartouche-mindmap';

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
