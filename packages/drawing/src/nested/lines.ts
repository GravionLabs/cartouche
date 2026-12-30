// Where the lines and labels of the links between elements go, which may lie in others.

import { barAnchors, type BarEnd } from '../route/bar';
import { labelPlace, segmentIndex } from '../route/labels';
import { type Ends, orthogonal } from '../route/orthogonal';
import { RectIndex } from '../route/rect-index';
import { byPair, type Link, pairOf, PARALLEL_GAP } from '../route/straight';
import { textSize } from '../text';
import {
  type Point,
  type Rect,
  ancestorsOf,
  type Nestable,
  type Nesting,
  nestingOf,
} from '@gravionlabs/cartouche-format';
import type { MovableLine } from './apart';

/** The room of the border of an element with others inside, which no label is to lie on. */
const BORDER = 2;

/** A diagram with elements in others and its layout, as far as its lines need them. */
export interface NestedLines<E extends Nestable, L extends Link> {
  readonly elements: readonly E[];
  readonly links: readonly L[];
  /** Where each element is. */
  readonly rects: ReadonlyMap<string, Rect>;
  /** The first lines, as of `nestedRoutes`; a link without one is left out. */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** Whether an element is drawn as a circle that fills its box, unless others lie in it. */
  readonly isDot: (element: E) => boolean;
  /**
   * Which elements are drawn as bars, unless others lie in them; the ends of their lines are spread
   * along them. `sideways` when the bars stand upright.
   */
  readonly bars?: { readonly isBar: (element: E) => boolean; readonly sideways: boolean };
  /** The height of the heading of an element with others inside. */
  readonly headingOf: (element: E) => number;
  /** The label of a link; empty for none. */
  readonly labelOf: (link: L) => string;
  /** The room of the ends of a line. */
  readonly ends: Ends;
  /** As of `Placed`. */
  readonly rightBorderOf?: (element: E) => number;
  /**
   * `moveApart`, for lines of different links not to run on one another. Passed in, so that it is
   * only in the bundles of the kinds that use it.
   */
  readonly keepApart?: (
    lines: readonly NestedLine[],
    rects: ReadonlyMap<string, Rect>,
    ends: Ends,
  ) => readonly (readonly Point[])[];
}

/** A line, with how its ends lie in others. */
export interface NestedLine extends MovableLine {
  /** The elements that one of its ends lies in. */
  readonly holders: ReadonlySet<string>;
  /** Whether it runs between an element and one that holds it, or from one to itself. */
  readonly inward: boolean;
}

export interface RoutedLink<L extends Link> {
  readonly link: L;
  /** Its line of right angles from `from` to `to`. */
  readonly points: readonly Point[];
}

export interface LinkLabel {
  readonly linkId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

/** The elements with their places, and what of them holds others. */
export interface Placed<E extends Nestable> extends Pick<
  NestedLines<E, Link>,
  'elements' | 'rects' | 'isDot' | 'headingOf'
> {
  readonly nesting: Nesting<E>;
  /**
   * How wide the right border of an element with others inside is, where it is wider than a line:
   * no label lies on it.
   */
  readonly rightBorderOf?: (element: E) => number;
}

/**
 * The line of each link with a first line, at right angles, and the labels in the order of the
 * links, clear of the cards, of the headings and of each other.
 */
export function drawNestedLines<E extends Nestable, L extends Link>(
  diagram: NestedLines<E, L>,
): { readonly lines: readonly RoutedLink<L>[]; readonly labels: readonly LinkLabel[] } {
  const { rects, routes, ends } = diagram;
  const placed: Placed<E> = { ...diagram, nesting: nestingOf(diagram.elements) };
  const rect = (id: string) => rects.get(id)!;
  const elements = new Map(diagram.elements.map((element) => [element.id, element]));
  const known = diagram.links.filter(({ id }) => routes.has(id));
  const pairs = byPair(known);
  const obstaclesFor = obstacleIndex(placed);

  const holdersOf = ({ from, to }: Link) =>
    new Set([...ancestorsOf(placed.nesting, from), ...ancestorsOf(placed.nesting, to)]);

  /** Whether a line runs between an element and one that holds it, or from one to itself. */
  const isInward = ({ from, to }: Link) =>
    from === to ||
    ancestorsOf(placed.nesting, from).includes(to) ||
    ancestorsOf(placed.nesting, to).includes(from);
  const anchors = barPoints(
    diagram,
    known.filter((link) => !isInward(link)),
    placed.nesting,
  );

  let lines: readonly RoutedLink<L>[] = known.map((link) => {
    const { from, to } = link;
    const route = routes.get(link.id)!;
    // The loop and the line between an element and one that holds it already run at right angles.
    if (isInward(link)) return { link, points: route };
    const pair = pairs.get(pairOf(link))!;
    const points = orthogonal(
      anchors.get(`from ${link.id}`) ?? onDot(route[0]!, elements.get(from)!, placed, rect(from)),
      anchors.get(`to ${link.id}`) ??
        onDot(route[route.length - 1]!, elements.get(to)!, placed, rect(to)),
      rect(from),
      rect(to),
      obstaclesFor(holdersOf(link)),
      (pair.indexOf(link) - (pair.length - 1) / 2) * PARALLEL_GAP,
      ends,
    );
    return { link, points };
  });
  if (diagram.keepApart) {
    const apart = diagram.keepApart(
      lines.map((line) => {
        const holders = holdersOf(line.link);
        return { ...line, holders, inward: isInward(line.link), obstacles: obstaclesFor(holders) };
      }),
      rects,
      ends,
    );
    lines = lines.map(({ link }, index) => ({ link, points: apart[index]! }));
  }
  return { lines, labels: linkLabels(lines, diagram.labelOf, placed) };
}

/** Where the ends of the links on bars are, by `from <id>` and `to <id>`. */
function barPoints<E extends Nestable, L extends Link>(
  { elements, rects, bars }: NestedLines<E, L>,
  links: readonly L[],
  nesting: Nesting<E>,
): ReadonlyMap<string, Point> {
  const points = new Map<string, Point>();
  if (!bars) return points;
  const ends = new Map<string, BarEnd[]>(
    elements
      .filter((e) => !nesting.childrenOf.has(e.id) && bars.isBar(e))
      .map(({ id }) => [id, []]),
  );
  for (const { id, from, to } of links) {
    ends.get(from)?.push({ key: `from ${id}`, out: true, other: to });
    ends.get(to)?.push({ key: `to ${id}`, out: false, other: from });
  }
  for (const [id, own] of ends) {
    const anchors = barAnchors(rects.get(id)!, own, bars.sideways, (other) => rects.get(other)!);
    for (const [key, { point }] of anchors) points.set(key, point);
  }
  return points;
}

/** A line ends on the middle of a side of the box of a dot: elsewhere it would miss the circle. */
function onDot<E extends Nestable>(
  point: Point,
  element: E,
  { nesting, isDot }: Placed<E>,
  rect: Rect,
): Point {
  if (nesting.childrenOf.has(element.id) || !isDot(element)) return point;
  const level = point.y === rect.y || point.y === rect.y + rect.height;
  return level
    ? { x: rect.x + rect.width / 2, y: point.y }
    : { x: point.x, y: rect.y + rect.height / 2 };
}

/** The heading of an element with others inside, at its top. */
function headingBox<E extends Nestable>(element: E, { headingOf, rects }: Placed<E>): Rect {
  const { x, y, width } = rects.get(element.id)!;
  return { x, y, width, height: headingOf(element) };
}

/**
 * What a line should go around: every card, but of the elements that one of its ends lies in only
 * the headings, as it has to cross their borders.
 */
export function obstacleIndex<E extends Nestable>(
  placed: Placed<E>,
  /** What a line goes around of an element without the whole of its rectangle. */
  boxesOf: (element: E) => readonly Rect[] = (element) => [placed.rects.get(element.id)!],
): (holders: ReadonlySet<string>) => RectIndex {
  const { elements, nesting } = placed;
  const made = new Map<string, RectIndex>();
  return (holders) => {
    const key = JSON.stringify([...holders].sort());
    let index = made.get(key);
    if (!index) {
      index = new RectIndex(
        elements.flatMap((e) =>
          nesting.childrenOf.has(e.id) && holders.has(e.id) ? [headingBox(e, placed)] : boxesOf(e),
        ),
      );
      made.set(key, index);
    }
    return index;
  };
}

/**
 * The labels in the middle of their lines, else beside them. An element with others inside takes
 * only its heading and its border: between those, labels have their place.
 */
export function linkLabels<E extends Nestable, L extends Link>(
  lines: readonly RoutedLink<L>[],
  labelOf: (link: L) => string,
  diagram: Placed<E>,
): LinkLabel[] {
  const { elements, nesting, rects } = diagram;
  const segments = segmentIndex(lines.map(({ points }) => points));
  const taken = new RectIndex(
    elements.flatMap((element) => {
      const box = rects.get(element.id)!;
      if (!nesting.childrenOf.has(element.id)) return [box];
      const { x, y, width, height } = box;
      const right = diagram.rightBorderOf?.(element) ?? BORDER;
      return [
        headingBox(element, diagram),
        { x, y, width: BORDER, height },
        { x: x + width - right, y, width: right, height },
        { x, y: y + height - BORDER, width, height: BORDER },
      ];
    }),
  );
  const placed = new RectIndex();
  return lines.flatMap(({ link, points }) => {
    const text = labelOf(link);
    if (!text) return [];
    const { x, y, box } = labelPlace(points, textSize(text), taken, placed, segments);
    taken.add(box);
    placed.add(box);
    return [{ linkId: link.id, text, x, y, box }];
  });
}
