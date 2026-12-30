// Taking a part of a flowchart over into the same or another one, as pure functions.

import {
  copyNested,
  type NestedPasting,
  type PastedPart,
  pasteNested,
  type Point,
} from '@gravionlabs/cartouche-format';
import {
  addFlowchartLine,
  addFlowchartNode,
  type FlowchartRects,
  setFlowchartParent,
} from './edits';
import { FLOWCHART_KIND, FLOWCHART_VERSION, type Flowchart, type FlowchartNode } from './model';

/**
 * The selected nodes and groups as a flowchart of their own, or `undefined` when there are none:
 * what lies in a selected group comes with it, and so do the lines whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyFlowchartNodes(
  flowchart: Flowchart,
  ids: readonly string[],
  layout: FlowchartRects,
): Flowchart | undefined {
  const nodes = copyNested(flowchart.nodes, layout(flowchart), ids);
  if (!nodes) return undefined;
  const copied = new Set(nodes.map(({ id }) => id));
  return {
    kind: FLOWCHART_KIND,
    version: FLOWCHART_VERSION,
    name: flowchart.name,
    nodes,
    lines: flowchart.lines.filter((l) => copied.has(l.from) && copied.has(l.to)),
  };
}

const pasting = (layout: FlowchartRects): NestedPasting<Flowchart, FlowchartNode> => ({
  elements: ({ nodes }) => nodes,
  rects: layout,
  isOriginal: (node, { text, type }) => node.text === text && node.type === type,
  // The edit gives an id of its own.
  add: addFlowchartNode,
  setParent: setFlowchartParent,
  addLines: (flowchart, copy, idOf) => {
    let next = flowchart;
    const lineIds = new Map<string, string>();
    for (const { id, from, to, ...fields } of copy.lines) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addFlowchartLine(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      lineIds.set(id, next.lines.at(-1)!.id);
    }
    return { diagram: next, lineIds };
  },
});

/**
 * The nodes of `copy` added to the flowchart under new ids, with the lines among them; see
 * {@link pasteNested}. A node is taken for the original of a copied one when it has its id, text and
 * type.
 */
export function pasteFlowchartNodes(
  flowchart: Flowchart,
  copy: Flowchart,
  layout: FlowchartRects,
  middle?: Point,
): PastedPart<Flowchart> {
  return pasteNested(pasting(layout), flowchart, copy, middle);
}
