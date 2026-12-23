import type { DiagramLayout, Point, Rect } from '@gravionlabs/cartouche-format';
import { layoutNested } from '../nested/layout';
import { nestingOf } from '../nested/nesting';
import type { ComponentDiagram } from './model';
import { componentRoutes } from './routes';
import { componentSize } from './size';

/**
 * Room between the border of an element and the elements inside it; below its heading too. A
 * relation of an element to itself fits into it.
 */
export const COMPONENT_PADDING = 40;

export interface ComponentDiagramLayout extends DiagramLayout {
  /**
   * The first line of each relation by its id, from `from` to `to`; at an interface it ends on a
   * side of the circle's height, as wide as the name. A relation from or to an unknown element has
   * none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every element and relation. Given positions are kept, and an element with others inside
 * encloses them; the same diagram gives the same layout, in whole pixels.
 *
 * Elements without a position are placed in layers, in the direction and spacing of the diagram. An
 * interface lies between the component that requires it and the one that provides it, in this order
 * along the direction.
 */
export function layoutComponentDiagram(diagram: ComponentDiagram): ComponentDiagramLayout {
  const labels = new Map(diagram.relations.map(({ id, label }) => [id, label ?? '']));
  const placed = layoutNested({
    elements: diagram.elements,
    // The layers follow the links: the provider comes after the interface.
    links: diagram.relations.map((r) =>
      r.kind === 'provides' ? { ...r, from: r.to, to: r.from } : r,
    ),
    direction: diagram.direction,
    spacing: diagram.spacing,
    sizeOf: componentSize,
    labelOf: ({ id }) => labels.get(id)!,
    padding: COMPONENT_PADDING,
  });
  const rects = new Map(diagram.elements.map(({ id }) => [id, placed.elements.get(id)!]));
  const routes = componentRoutes(diagram, rects, nestingOf(diagram.elements));
  const elements = new Map<string, Rect>(rects);
  for (const [id, points] of routes) elements.set(id, around(points));
  return { bounds: around([...elements.values()].flatMap(corners)), elements, routes };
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
