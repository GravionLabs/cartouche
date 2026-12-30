// Taking a part of a data flow diagram over into the same or another one, as pure functions.

import {
  copyNested,
  type NestedPasting,
  type PastedPart,
  pasteNested,
  type Point,
} from '@gravionlabs/cartouche-format';
import { addDataFlow, addDataFlowElement, type DataFlowLayout, setDataFlowParent } from './edits';
import {
  DATA_FLOW_DIAGRAM_KIND,
  DATA_FLOW_DIAGRAM_VERSION,
  type DataFlowDiagram,
  type DataFlowElement,
} from './model';

/**
 * The selected elements as a diagram of their own, or `undefined` when there are none: the elements
 * inside a selected one come with it, and so do the flows whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyDataFlowElements(
  diagram: DataFlowDiagram,
  ids: readonly string[],
  layout: DataFlowLayout,
): DataFlowDiagram | undefined {
  const elements = copyNested(diagram.elements, layout(diagram), ids);
  if (!elements) return undefined;
  const copied = new Set(elements.map(({ id }) => id));
  return {
    kind: DATA_FLOW_DIAGRAM_KIND,
    version: DATA_FLOW_DIAGRAM_VERSION,
    name: diagram.name,
    elements,
    flows: diagram.flows.filter((f) => copied.has(f.from) && copied.has(f.to)),
  };
}

const pasting = (layout: DataFlowLayout): NestedPasting<DataFlowDiagram, DataFlowElement> => ({
  elements: ({ elements }) => elements,
  rects: layout,
  isOriginal: (element, { name, type }) => element.name === name && element.type === type,
  // The edit gives an id of its own.
  add: addDataFlowElement,
  setParent: setDataFlowParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const lineIds = new Map<string, string>();
    for (const { id, from, to, ...fields } of copy.flows) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addDataFlow(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      lineIds.set(id, next.flows.at(-1)!.id);
    }
    return { diagram: next, lineIds };
  },
});

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. An element is
 * taken for the original of a copied one when it has its id, name and type.
 */
export function pasteDataFlowElements(
  diagram: DataFlowDiagram,
  copy: DataFlowDiagram,
  layout: DataFlowLayout,
  middle?: Point,
): PastedPart<DataFlowDiagram> {
  return pasteNested(pasting(layout), diagram, copy, middle);
}
