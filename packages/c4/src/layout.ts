import { nestingOf } from '@gravionlabs/cartouche-format';
import {
  annotateLinked,
  drawNestedLines,
  layoutNested,
  type LinkLabel,
} from '@gravionlabs/cartouche-drawing';
import type { DiagramLayout, Point, Rect } from '@gravionlabs/cartouche-format';
import { type C4Legend, C4_LEGEND, legendAt, legendEntries } from './legend';
import type { C4Diagram, C4Relation } from './model';
import { ontoOutline } from './outline';
import { c4Label, c4Size, lookOf } from './size';

/**
 * Room between the border of an element and the elements inside it; below its heading too. A
 * relation of an element to itself fits into it.
 */
export const C4_PADDING = 40;
/** How long the straight pieces at the ends of a line should be: the last one has the arrow. */
const ENDS = { start: 4, end: 14 };

export interface C4DiagramLayout extends DiagramLayout {
  /**
   * The line of each relation by its id, at right angles from the outline of `from` to that of
   * `to`. A relation from or to an unknown element has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** The labels of the relations that have a text or a technology. */
  readonly labels: readonly LinkLabel[];
  /** Below everything else; none for a diagram without elements. */
  readonly legend?: C4Legend;
}

/**
 * Places every element, relation and label, and the legend below them. Given positions are kept,
 * and an element with others inside encloses them; the same diagram gives the same layout.
 *
 * Elements without a position are placed in layers, in the direction and spacing of the diagram.
 */
export function layoutC4Diagram(diagram: C4Diagram): C4DiagramLayout {
  const labelsOf = new Map(diagram.relations.map((r) => [r.id, c4Label(r)]));
  const labelOf = ({ id }: C4Relation) => labelsOf.get(id)!;
  const placed = layoutNested({
    elements: diagram.elements,
    links: diagram.relations,
    direction: diagram.direction,
    spacing: diagram.spacing,
    sizeOf: c4Size,
    labelOf,
    padding: C4_PADDING,
  });
  const elements = new Map<string, Rect>(
    diagram.elements.map(({ id }) => [id, placed.elements.get(id)!]),
  );
  const { childrenOf } = nestingOf(diagram.elements);
  const holds = (id: string) => childrenOf.has(id);
  const { lines, labels } = drawNestedLines({
    elements: diagram.elements,
    links: diagram.relations,
    rects: elements,
    routes: placed.routes,
    isDot: () => false,
    headingOf: (element) => c4Size(element, true).height,
    labelOf,
    ends: ENDS,
  });

  const byId = new Map(diagram.elements.map((element) => [element.id, element]));
  const onto = (id: string, point: Point, next: Point) =>
    ontoOutline(point, next, elements.get(id)!, lookOf(byId.get(id)!, holds(id)));
  const routes = new Map(
    lines.map(({ link, points }) => {
      const line = [...points];
      const last = line.length - 1;
      line[0] = onto(link.from, points[0]!, points[1]!);
      line[last] = onto(link.to, points[last]!, points[last - 1]!);
      return [link.id, line as readonly Point[]];
    }),
  );

  const empty = elements.size === 0;
  for (const [id, points] of routes) elements.set(id, around(points));
  const annotated =
    diagram.annotations &&
    annotateLinked(diagram.annotations, {
      elements,
      routes,
      labels,
      ids: diagram.elements.map(({ id }) => id),
      headingOf: (id) => (holds(id) ? c4Size(byId.get(id)!, true).height : undefined),
    });
  const all = annotated?.elements ?? elements;
  const drawn = {
    elements: all,
    routes,
    labels,
    ...(annotated && { annotations: annotated.annotations }),
  };
  const content = [...all.values(), ...labels.map(({ box }) => box)];
  const room = around(content.flatMap(corners));
  if (empty) return { ...drawn, bounds: room };

  // Below the notes and frames too, so that none of them covers it.
  const legend = legendAt(
    { x: room.x, y: room.y + room.height + C4_LEGEND.margin },
    legendEntries(diagram.elements, holds),
  );
  return { ...drawn, bounds: around([...corners(room), ...corners(legend.box)]), legend };
}

const corners = ({ x, y, width, height }: Rect): Point[] => [
  { x, y },
  { x: x + width, y: y + height },
];

/** The smallest rectangle around all points; an empty one at the origin for none. */
function around(points: readonly Point[]): Rect {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
