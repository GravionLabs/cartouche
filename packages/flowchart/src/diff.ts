// What differs between two flowcharts: nodes, groups and lines are matched by their id.

import { diffNested, type NestedParts } from '@gravionlabs/cartouche-drawing';
import type { DiagramDiff, DiffOptions } from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine, FlowchartNode } from './model';

export const FLOWCHART_PARTS: NestedParts<Flowchart, FlowchartNode, FlowchartLine> = {
  element: ({ type }) => type,
  link: 'line',
  elements: ({ nodes }) => nodes,
  links: ({ lines }) => lines,
  nameOf: ({ text }) => text,
  diagramFields: ({ name, description, direction, spacing }) => ({
    name,
    description,
    direction,
    spacing,
  }),
  elementFields: ({ type, shape, text, color, parent }) => ({ type, shape, text, color, parent }),
  linkFields: ({ from, to, text, style, arrow }) => ({ from, to, text, style, arrow }),
};

/** The {@link DiagramKind.diff} of flowcharts. */
export const diffFlowcharts = (
  from: Flowchart,
  to: Flowchart,
  options?: DiffOptions,
): DiagramDiff => diffNested(FLOWCHART_PARTS, from, to, options);
