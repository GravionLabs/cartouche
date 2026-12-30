import {
  annotateLinked,
  cardIndex,
  drawDetouredLines,
  layoutNested,
  type LinkLabel,
  SHAPE_LEGEND,
} from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  isHorizontal,
  type Point,
  type Rect,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { crossingsOf } from './crossings';
import { type DataFlowLegend, legendAt } from './legend';
import type { DataFlowDiagram, DataFlowElement } from './model';
import { inBoundaries } from './nesting';
import { ontoShape } from './shape';
import { dataFlowLabel, dataFlowSize } from './size';

/**
 * Room between the frame of a boundary and what lies in it; below its heading too. A flow of an
 * element to itself fits into it.
 */
export const DATA_FLOW_PADDING = 40;
/** How long the straight pieces at the ends of a line should be: the last one has the arrow. */
const ENDS = { start: 4, end: 14 };

export interface DataFlowDiagramLayout extends DiagramLayout {
  /**
   * The line of each flow by its id, at right angles from the outline of `from` to that of `to`. A
   * flow from or to an unknown element has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** The labels of the flows that have a text or a protocol. */
  readonly labels: readonly LinkLabel[];
  /** The boundaries each flow crosses, as of `crossingsOf`. */
  readonly crossings: ReadonlyMap<string, readonly DataFlowElement[]>;
  /** Below everything else; none for a diagram without elements. */
  readonly legend?: DataFlowLegend;
}

/**
 * Places every element, flow and label, and the legend below them. Given positions are kept, and a
 * boundary encloses what lies in it; the same diagram gives the same layout.
 *
 * Elements without a position are placed in layers, in the direction and spacing of the diagram.
 */
export function layoutDataFlowDiagram(diagram: DataFlowDiagram): DataFlowDiagramLayout {
  return layoutWithCrossings(diagram, crossingsOf(diagram));
}

/**
 * `layoutDataFlowDiagram` with the flows that cross a boundary given, for a drawing of two states. The
 * legend follows them.
 */
export function layoutWithCrossings(
  diagram: DataFlowDiagram,
  crossings: DataFlowDiagramLayout['crossings'],
): DataFlowDiagramLayout {
  const { flows, direction, spacing } = diagram;
  const nested = inBoundaries(diagram.elements);
  const placed = layoutNested({
    elements: nested,
    links: flows,
    direction,
    spacing,
    sizeOf: dataFlowSize,
    labelOf: dataFlowLabel,
    padding: DATA_FLOW_PADDING,
  });
  const elements = new Map<string, Rect>(nested.map(({ id }) => [id, placed.elements.get(id)!]));
  const { lines, labels } = drawDetouredLines(
    {
      elements: nested,
      links: flows,
      rects: elements,
      routes: placed.routes,
      isDot: () => false,
      headingOf: (element) => dataFlowSize(element, true).height,
      labelOf: dataFlowLabel,
      ends: ENDS,
    },
    { sideways: isHorizontal(direction ?? 'top-bottom'), detourPast: cardIndex },
  );

  const typeOf = new Map(nested.map(({ id, type }) => [id, type]));
  const onto = (id: string, point: Point, next: Point) =>
    ontoShape(point, next, elements.get(id)!, typeOf.get(id)!);
  const routes = new Map(
    lines.map(({ link, points }) => {
      const line = [...points];
      const last = line.length - 1;
      line[0] = onto(link.from, points[0]!, points[1]!);
      line[last] = onto(link.to, points[last]!, points[last - 1]!);
      return [link.id, line as readonly Point[]];
    }),
  );
  const empty = nested.length === 0;
  for (const [id, points] of routes) {
    elements.set(id, unionRects(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  const holding = new Set(nested.map(({ parent }) => parent));
  const byId = new Map(nested.map((element) => [element.id, element]));
  const annotated =
    diagram.annotations &&
    annotateLinked(diagram.annotations, {
      elements,
      routes,
      labels,
      ids: nested.map(({ id }) => id),
      headingOf: (id) => (holding.has(id) ? dataFlowSize(byId.get(id)!, true).height : undefined),
    });
  const all = annotated?.elements ?? elements;
  const drawn = {
    elements: all,
    routes,
    labels,
    crossings,
    ...(annotated && { annotations: annotated.annotations }),
  };
  const boxes = [...all.values(), ...labels.map(({ box }) => box)];
  const content = boxes.length > 0 ? unionRects(boxes) : { x: 0, y: 0, width: 0, height: 0 };
  if (empty) return { ...drawn, bounds: content };

  // Below the notes and frames too, so that none of them covers it.
  const legend = legendAt(
    { x: content.x, y: content.y + content.height + SHAPE_LEGEND.margin },
    new Set([
      ...typeOf.values(),
      ...[...routes.keys()].map((id) => (crossings.has(id) ? 'crossing' : 'flow')),
    ]),
  );
  return { ...drawn, bounds: unionRects([content, legend.box]), legend };
}
