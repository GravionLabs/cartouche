// What the specs ask Mermaid. It sanitizes labels with DOMPurify, so they need jsdom.

import mermaid from 'mermaid';

/** What Mermaid reads from the text; it throws when its parser refuses it. */
export async function read(source: string) {
  await mermaid.parse(source);
  const { db } = (await mermaid.mermaidAPI.getDiagramFromText(source)) as unknown as {
    db: {
      getAccTitle(): string;
      getDirection(): string;
      getData(): {
        nodes: {
          id: string;
          label?: string;
          shape?: string;
          isGroup?: boolean;
          parentId?: string;
          cssClasses?: string;
        }[];
        edges: { start: string; end: string; label?: string }[];
      };
    };
  };
  // Mermaid keeps entity codes in a form of its own until it draws.
  // It writes the break of a label as `<br>`.
  const shown = (value: string) =>
    value
      .replace(/<br>/g, '<br/>')
      .replace(/ﬂ°°(\d+)¶ß/g, (_, code: string) => String.fromCharCode(Number(code)));
  const { nodes, edges } = db.getData();
  return {
    title: shown(db.getAccTitle()),
    direction: db.getDirection(),
    nodes: new Map(
      nodes.map((n) => [
        n.id,
        {
          label: shown(n.label ?? ''),
          shape: n.shape,
          group: n.isGroup,
          parent: n.parentId,
          external: (n.cssClasses ?? '').split(' ').includes('external'),
        },
      ]),
    ),
    edges: edges.map((e) => ({ from: e.start, to: e.end, label: shown(e.label ?? '') })),
  };
}
