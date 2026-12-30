import {
  annotateLinked,
  drawDetouredLines,
  layoutNested,
  type LinkLabel,
} from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  isHorizontal,
  nestingOf,
  type Point,
  type Rect,
  unionRects,
} from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine } from './model';
import { ontoShape } from './outline';
import { flowchartLabel, flowchartSize, shapeOf } from './size';

/**
 * Room between the border of a group and what lies in it; below its heading too. A line of an
 * element to itself fits into it.
 */
export const FLOWCHART_PADDING = 40;
/** How long the straight pieces at the ends of a line should be: each may have an arrow. */
const ENDS = { start: 14, end: 14 };

export interface FlowchartLayout extends DiagramLayout {
  /**
   * The line of each line by its id, at right angles from the outline of `from` to that of `to`. A
   * line from or to an unknown node has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** The labels of the lines that have a text. */
  readonly labels: readonly LinkLabel[];
  /** The ids of the nodes and groups that are drawn as a frame: groups and what holds others. */
  readonly frames: ReadonlySet<string>;
}

/**
 * Places every node, line and label. Given positions are kept, and a group with others inside
 * encloses them; the same flowchart gives the same layout.
 *
 * Nodes without a position are placed in layers, in the direction and spacing of the flowchart.
 */
export function layoutFlowchart(flowchart: Flowchart): FlowchartLayout {
  const { nodes, lines, direction, spacing } = flowchart;
  const placed = layoutNested({
    elements: nodes,
    links: lines,
    direction,
    spacing,
    sizeOf: flowchartSize,
    labelOf: flowchartLabel,
    padding: FLOWCHART_PADDING,
  });
  const elements = new Map<string, Rect>(nodes.map(({ id }) => [id, placed.elements.get(id)!]));
  const nesting = nestingOf(nodes);
  const frames = new Set(
    nodes
      .filter(({ id, type }) => type === 'group' || nesting.childrenOf.has(id))
      .map(({ id }) => id),
  );
  const { lines: drawn, labels } = drawDetouredLines(
    {
      elements: nodes,
      links: lines,
      rects: elements,
      routes: placed.routes,
      isDot: () => false,
      headingOf: (node) => flowchartSize(node, true).height,
      labelOf: flowchartLabel,
      ends: ENDS,
    },
    { sideways: isHorizontal(direction ?? 'top-bottom') },
  );

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const onto = ({ from, to }: FlowchartLine, points: readonly Point[]): Point[] => {
    const at = (id: string, point: Point, next: Point) =>
      frames.has(id) ? point : ontoShape(point, next, elements.get(id)!, shapeOf(byId.get(id)!));
    const line = [...points];
    const last = line.length - 1;
    line[0] = at(from, points[0]!, points[1]!);
    line[last] = at(to, points[last]!, points[last - 1]!);
    return line;
  };
  const routes = new Map<string, readonly Point[]>(
    drawn.map(({ link, points }) => [link.id, onto(link, points)]),
  );

  for (const [id, points] of routes) elements.set(id, unionRects(points.map(dot)));
  const annotated =
    flowchart.annotations &&
    annotateLinked(flowchart.annotations, {
      elements,
      routes,
      labels,
      ids: nodes.map(({ id }) => id),
      // An empty group is taken as a whole.
      headingOf: (id) =>
        nesting.childrenOf.has(id) ? flowchartSize(byId.get(id)!, true).height : undefined,
    });
  const all = annotated?.elements ?? elements;
  const content = [...all.values(), ...labels.map(({ box }) => box)];
  return {
    bounds: content.length > 0 ? unionRects(content) : { x: 0, y: 0, width: 0, height: 0 },
    elements: all,
    routes,
    labels,
    frames,
    ...(annotated && { annotations: annotated.annotations }),
  };
}

const dot = (point: Point): Rect => ({ ...point, width: 0, height: 0 });
