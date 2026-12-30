// What differs between two data flow diagrams: elements and flows are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import { crossingsOf } from './crossings';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';

/** A flow with the ids of the boundaries it crosses, sorted; none for a flow that crosses none. */
type ComparedFlow = DataFlow & { readonly crosses?: readonly string[] };

export const DATA_FLOW_PARTS: NestedParts<DataFlowDiagram, DataFlowElement, ComparedFlow> = {
  element: ({ type }) => type,
  link: 'flow',
  elements: ({ elements }) => elements,
  links: ({ flows }) => flows,
  diagramFields: ({ name, description, direction, spacing }) => ({
    name,
    description,
    direction,
    spacing,
  }),
  elementFields: ({ type, name, description, color, parent }) => ({
    type,
    name,
    description,
    color,
    parent,
  }),
  linkFields: ({ from, to, text, protocol, crosses }) => ({ from, to, text, protocol, crosses }),
};

/** A diagram whose flows say which boundaries they cross, so that a comparison sees a change. */
function withCrossings(diagram: DataFlowDiagram): DataFlowDiagram {
  const crossings = crossingsOf(diagram);
  const flows: ComparedFlow[] = diagram.flows.map((flow) => ({
    ...flow,
    crosses: crossings
      .get(flow.id)
      ?.map(({ id }) => id)
      .sort(),
  }));
  return { ...diagram, flows };
}

/**
 * The {@link DiagramKind.diff} of data flow diagrams. A flow that crosses other boundaries than
 * before is changed in its field `crosses`, also when only the parent of an element changed.
 */
export const diffDataFlowDiagrams = (
  from: DataFlowDiagram,
  to: DataFlowDiagram,
  options?: DiffOptions,
): DiagramDiff => diffNested(DATA_FLOW_PARTS, withCrossings(from), withCrossings(to), options);
