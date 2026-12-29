// What the specs ask Mermaid. It sanitizes labels with DOMPurify, so they need jsdom. The same as
// packages/c4/src/testing-mermaid.ts, which this package may not import (ADR 0001), with the links.

import mermaid from 'mermaid';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
export async function read(source: string) {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: {
      getDirection(): string;
      getData(): {
        nodes: {
          id: string;
          label?: string;
          shape?: string;
          isGroup?: boolean;
          parentId?: string;
        }[];
        edges: {
          start: string;
          end: string;
          label?: string;
          thickness?: string;
          arrowTypeStart?: string;
          arrowTypeEnd?: string;
        }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  const shown = (value: string) =>
    value.replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    direction: db.getDirection(),
    nodes: new Map(
      nodes.map((n) => [
        n.id,
        { label: shown(n.label ?? ''), shape: n.shape, group: n.isGroup, parent: n.parentId },
      ]),
    ),
    edges: edges.map((e) => ({
      from: e.start,
      to: e.end,
      label: shown(e.label ?? ''),
      thickness: e.thickness,
      start: e.arrowTypeStart,
      end: e.arrowTypeEnd,
    })),
  };
}
