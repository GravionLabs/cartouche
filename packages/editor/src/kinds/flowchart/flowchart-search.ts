import type { Flowchart } from '@gravionlabs/cartouche-flowchart';
import type { SearchableElement } from '../../documents/editor-kind';

/** Nodes and groups by their text, and lines between known ones by theirs. */
export function searchableFlowchartElements(flowchart: Flowchart): readonly SearchableElement[] {
  const nodes = new Set(flowchart.nodes.map(({ id }) => id));
  return [
    ...flowchart.nodes.map(({ id, text }) => ({ id, texts: [text] })),
    ...flowchart.lines.flatMap(({ id, from, to, text }) =>
      text !== undefined && nodes.has(from) && nodes.has(to) ? [{ id, texts: [text] }] : [],
    ),
  ];
}
