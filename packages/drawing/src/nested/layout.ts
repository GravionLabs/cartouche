// Where elements go that lie in others, and the first lines between them.

import { overlaps, RectIndex } from '../route/rect-index';
import { byPair, type Link, PARALLEL_GAP, straightRoutes } from '../route/straight';
import { textSize } from '../text';
import {
  type DiagramLayout,
  type Direction,
  type GraphEdge,
  layoutGraph,
  type Point,
  type Rect,
  type Spacing,
  SPACING_GAPS,
  type Size,
} from '@gravionlabs/cartouche-format';
import { ancestorsOf, type Nestable, type Nesting, nestingOf } from './nesting';

/** What is placed. */
export interface Placeable extends Nestable {
  /** Of the whole diagram, not relative to the parent. That of one that others lie in is ignored. */
  readonly position?: Point;
}

/** A diagram with elements in others, as far as its layout needs it. */
export interface NestedDiagram<E extends Placeable, L extends Link> {
  readonly elements: readonly E[];
  readonly links: readonly L[];
  readonly direction?: Direction;
  readonly spacing?: Spacing;
  /**
   * The size of the card of an element. For one that others lie in (`holds`) it is the least it
   * takes: its height is that of its heading.
   */
  readonly sizeOf: (element: E, holds: boolean) => Size;
  /** The label of a link; empty for none. */
  readonly labelOf: (link: L) => string;
  /** Room between the border of an element and the elements inside it; below its heading too. */
  readonly padding: number;
}

export interface NestedLayout extends DiagramLayout {
  /** The first line of each link by its id, as of `nestedRoutes`. */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every element and link. Given positions are kept, and an element with others inside
 * encloses them; the same diagram gives the same layout, in whole pixels.
 *
 * Elements without a position are placed in layers, in the direction and spacing of the diagram.
 * Where some elements of one level are placed already, by a position of their own or of an element
 * inside them, the others go to the right of them, or else below.
 */
export function layoutNested<E extends Placeable, L extends Link>(
  diagram: NestedDiagram<E, L>,
): NestedLayout {
  const { padding } = diagram;
  const options = { direction: diagram.direction, spacing: diagram.spacing };
  const gap = SPACING_GAPS[diagram.spacing ?? 'normal'].node;
  const nesting = nestingOf(diagram.elements);
  const { parentOf, childrenOf, roots } = nesting;
  const sizes = new Map(
    diagram.elements.map((e) => [e.id, diagram.sizeOf(e, childrenOf.has(e.id))]),
  );

  const subtree = (element: E): E[] => [
    element,
    ...(childrenOf.get(element.id) ?? []).flatMap(subtree),
  ];
  /** Whether an element or one inside it has a position. */
  const isFixed = (element: E): boolean =>
    childrenOf.has(element.id)
      ? childrenOf.get(element.id)!.some(isFixed)
      : element.position !== undefined;
  const given = diagram.elements.flatMap((e) =>
    e.position && !childrenOf.has(e.id)
      ? [{ id: e.id, rect: { ...e.position, ...sizes.get(e.id)! } }]
      : [],
  );

  const rects = new Map<string, Rect>();

  /** Places the elements of one level; `holder` is the element they lie in. */
  const arrange = (level: readonly E[], holder?: string): void => {
    const fixed = level.filter(isFixed);
    for (const element of fixed) {
      const children = childrenOf.get(element.id);
      if (!children) {
        rects.set(element.id, { ...element.position!, ...sizes.get(element.id)! });
        continue;
      }
      arrange(children, element.id);
      const inside = children.map(({ id }) => rects.get(id)!);
      rects.set(element.id, enclose(union(inside), sizes.get(element.id)!, padding));
    }

    const free = level.filter((e) => !isFixed(e)).flatMap(subtree);
    if (free.length === 0) return;
    const ids = new Set(free.map(({ id }) => id));
    const graph = layoutGraph(
      {
        nodes: free.map(({ id }) => {
          const size = sizes.get(id)!;
          const parent = parentOf.get(id);
          return {
            id,
            ...size,
            ...(parent !== undefined && ids.has(parent) ? { parent } : {}),
            ...(childrenOf.has(id) ? { padding, heading: size.height } : {}),
          };
        }),
        edges: diagram.links
          .filter((l) => ids.has(l.from) && ids.has(l.to))
          .map((l) => edge(l, diagram.labelOf(l))),
      },
      options,
    );
    const block = graph.bounds;
    const at = (start: Point): [string, Rect][] =>
      [...graph.nodes].map(([id, rect]) => [
        id,
        { ...rect, x: rect.x - block.x + start.x, y: rect.y - block.y + start.y },
      ]);

    let start: Point = { x: 0, y: 0 };
    if (fixed.length > 0) {
      const box = union(fixed.map(({ id }) => rects.get(id)!));
      const inside = new Set(level.flatMap(subtree).map(({ id }) => id));
      // What stands where it was put, outside of the element these lie in.
      const others =
        holder === undefined ? [] : given.filter(({ id }) => !inside.has(id)).map((g) => g.rect);
      const beside = { x: right(box) + gap, y: box.y };
      const below = { x: box.x, y: bottom(box) + gap };
      start = [beside, below].find((candidate) => {
        const placed = { ...candidate, width: block.width, height: block.height };
        return !others.some((other) => overlaps(placed, other));
      }) ?? { x: box.x, y: bottom(union([box, ...others])) + gap };
    }
    for (const [id, rect] of at(start)) rects.set(id, rect);
  };
  arrange(roots);

  // From the inside to the outside, so that rounding cannot let anything stick out.
  for (const [id, rect] of rects) rects.set(id, rounded(rect));

  const routes = nestedRoutes(diagram.links, rects, nesting);
  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>(diagram.elements.map(({ id }) => [id, rects.get(id)!]));
  for (const [id, points] of routes) {
    elements.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  return { bounds: union([...elements.values()]), elements, routes };
}

/**
 * The first line of each link by its id, from the border of `from` to the border of `to`: straight
 * from border to border, a loop for one from an element to itself, and between an element and one
 * that holds it a straight piece inside the holder. A link from or to an unknown element has none.
 */
export function nestedRoutes(
  links: readonly Link[],
  rects: ReadonlyMap<string, Rect>,
  nesting: Nesting,
  /** Rectangles beside those of the elements that a line inside an element should go around. */
  others: readonly Rect[] = [],
): Map<string, readonly Point[]> {
  const known = links.filter(({ from, to }) => rects.has(from) && rects.has(to));
  const holds = (holder: string, id: string) => ancestorsOf(nesting, id).includes(holder);
  const within = known.filter(({ from, to }) => holds(from, to) || holds(to, from));
  const nested = new Set(within);
  const routes = straightRoutes(
    known.filter((l) => !nested.has(l)),
    rects,
  );

  for (const pair of byPair(within).values()) {
    pair.forEach((link, index) => {
      const { from, to } = link;
      const inward = holds(from, to);
      const [inner, outer] = inward ? [to, from] : [from, to];
      const ancestors = new Set(ancestorsOf(nesting, inner));
      const obstacles = new RectIndex([
        ...[...rects].flatMap(([id, rect]) => (id === inner || ancestors.has(id) ? [] : [rect])),
        ...others,
      ]);
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      const line = shortWay(rects.get(inner)!, rects.get(outer)!, offset, obstacles);
      routes.set(link.id, inward ? [line[1]!, line[0]!] : line);
    });
  }
  // In the order of the diagram.
  return new Map(known.map(({ id }) => [id, routes.get(id)!]));
}

/**
 * The straight line from a side of an element to the border of one that holds it: the one through
 * the fewest cards, and among those the shortest; to the right and left and below before above, where
 * the heading is.
 */
function shortWay(inner: Rect, outer: Rect, offset: number, obstacles: RectIndex): Point[] {
  const x = Math.round(inner.x + inner.width / 2 + offset);
  const y = Math.round(inner.y + inner.height / 2 + offset);
  const ways: Point[][] = [
    [
      { x: inner.x, y },
      { x: outer.x, y },
    ],
    [
      { x: right(inner), y },
      { x: right(outer), y },
    ],
    [
      { x, y: bottom(inner) },
      { x, y: bottom(outer) },
    ],
    [
      { x, y: inner.y },
      { x, y: outer.y },
    ],
  ];
  const cost = ([a, b]: Point[]) => {
    const through = new Set<Rect>();
    obstacles.collect(
      {
        x: Math.min(a!.x, b!.x),
        y: Math.min(a!.y, b!.y),
        width: Math.abs(a!.x - b!.x),
        height: Math.abs(a!.y - b!.y),
      },
      through,
    );
    return { crossed: through.size, length: Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y) };
  };
  return ways
    .map((way) => ({ way, ...cost(way) }))
    .sort((a, b) => a.crossed - b.crossed || a.length - b.length)[0]!.way;
}

/** The rectangle of an element around what lies in it; at least as wide as its heading needs. */
function enclose(inside: Rect, heading: Size, padding: number): Rect {
  return {
    x: inside.x - padding,
    y: inside.y - heading.height - padding,
    width: Math.max(heading.width, inside.width + 2 * padding),
    height: inside.height + heading.height + 2 * padding,
  };
}

const right = ({ x, width }: Rect): number => x + width;
const bottom = ({ y, height }: Rect): number => y + height;

/** `+ 0` turns `-0` into `0`. */
const rounded = ({ x, y, width, height }: Rect): Rect => ({
  x: Math.round(x) + 0,
  y: Math.round(y) + 0,
  width: Math.round(width) + 0,
  height: Math.round(height) + 0,
});

/** The edge of a link, with room for its label. */
function edge({ id, from, to }: Link, text: string): GraphEdge {
  return { id, source: from, target: to, ...(text ? { label: textSize(text) } : {}) };
}

/** The smallest rectangle around all; an empty one at the origin for none. */
function union(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, far, low] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    far = Math.max(far, right(rect));
    low = Math.max(low, bottom(rect));
  }
  return { x: left, y: top, width: far - left, height: low - top };
}
