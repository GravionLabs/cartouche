// Taking a part of an activity diagram over into the same or another one, as pure functions.

import type { Point } from '@gravionlabs/cartouche-format';
import { copyNested, type NestedPasting, pasteNested } from '../nested/clipboard';
import { addActivityFlow, addActivityNode } from './edits';
import { layoutActivityDiagram } from './layout';
import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  type ActivityDiagram,
  type ActivityNode,
} from './model';

/**
 * The selected nodes as a diagram of their own, or `undefined` when there are none, with the flows
 * whose two ends are copied; see {@link copyNested}.
 */
export function copyActivityElements(
  diagram: ActivityDiagram,
  ids: readonly string[],
): ActivityDiagram | undefined {
  const nodes = copyNested(diagram.nodes, layoutActivityDiagram(diagram).elements, ids);
  if (!nodes) return undefined;
  const copied = new Set(nodes.map(({ id }) => id));
  return {
    kind: ACTIVITY_DIAGRAM_KIND,
    version: ACTIVITY_DIAGRAM_VERSION,
    name: diagram.name,
    nodes,
    flows: diagram.flows.filter((f) => copied.has(f.from) && copied.has(f.to)),
  };
}

/** No node lies in another, so there is no parent to set. */
const PASTING: NestedPasting<ActivityDiagram, ActivityNode> = {
  elements: ({ nodes }) => nodes,
  rects: (diagram) => layoutActivityDiagram(diagram).elements,
  isOriginal: (node, { name, type }) => node.name === name && node.type === type,
  // The edit gives an id of its own, and leaves out a lane the diagram does not have.
  add: addActivityNode,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const ids: string[] = [];
    for (const { id: _, from, to, ...fields } of copy.flows) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addActivityFlow(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      ids.push(next.flows.at(-1)!.id);
    }
    return { diagram: next, ids };
  },
};

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. A node is
 * taken for the original of a copied one when it has its id, name and type. A copy keeps its lane
 * where the diagram has a lane with that id.
 */
export function pasteActivityElements(
  diagram: ActivityDiagram,
  copy: ActivityDiagram,
  middle?: Point,
): { diagram: ActivityDiagram; ids: readonly string[] } {
  return pasteNested(PASTING, diagram, copy, middle);
}
