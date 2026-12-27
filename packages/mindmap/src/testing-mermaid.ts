// What the specs ask Mermaid. It sanitizes labels with DOMPurify, so they need jsdom.

import mermaid from 'mermaid';

export interface ReadNode {
  readonly label: string;
  readonly children: readonly ReadNode[];
}

/** The tree that Mermaid reads from the text; it throws when its parser refuses it. */
export async function read(source: string): Promise<ReadNode> {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: { getMindmap(): MermaidNode };
  };
  return shown(db.getMindmap());
}

interface MermaidNode {
  readonly descr: string;
  readonly children?: readonly MermaidNode[];
}

/** Mermaid keeps entity codes in a form of its own until it draws. */
function shown({ descr, children = [] }: MermaidNode): ReadNode {
  return {
    label: descr.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code))),
    children: children.map(shown),
  };
}

/** The depth of every node, in the order of the tree. */
export function outline<T>(node: T, childrenOf: (node: T) => readonly T[], depth = 0): number[] {
  return [depth, ...childrenOf(node).flatMap((c) => outline(c, childrenOf, depth + 1))];
}
