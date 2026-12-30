// The bar where ways split and come together, of a fork or a join.

import type { Point, Rect, Size } from '@gravionlabs/cartouche-format';
import type { Link } from './straight';

/** How thick a bar is, how short it may be, and the room each way of one side has on it. */
const BAR = 6;
const MIN_BAR = 80;
const PORT_GAP = 32;

/**
 * The size of a bar. It lies across the direction of the diagram, upright when that is `sideways`,
 * and is long enough for `ways`, the number of links that end on one of its sides.
 */
export function barSize(sideways: boolean, ways = 0): Size {
  const length = Math.max(MIN_BAR, (ways + 1) * PORT_GAP);
  return sideways ? { width: BAR, height: length } : { width: length, height: BAR };
}

/** For each element, how many links leave it or how many lead to it, whichever is more. */
export function busiestSide(links: readonly Pick<Link, 'from' | 'to'>[]): Map<string, number> {
  const count = (ids: readonly string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  };
  const most = count(links.map(({ from }) => from));
  for (const [id, n] of count(links.map(({ to }) => to))) {
    most.set(id, Math.max(n, most.get(id) ?? 0));
  }
  return most;
}

/** One end of a link on a bar. */
export interface BarEnd {
  /** Under which its anchor is returned. */
  readonly key: string;
  /** Whether the link leaves the bar. */
  readonly out: boolean;
  /** The id of the element at the other end. */
  readonly other: string;
}

export interface BarAnchor {
  readonly side: 'top' | 'bottom' | 'left' | 'right';
  readonly point: Point;
}

/**
 * The anchors of the ends along a bar, by their keys: on the side that faces the other element,
 * spread in the order of the elements they come from or go to.
 */
export function barAnchors(
  box: Rect,
  ends: readonly BarEnd[],
  sideways: boolean,
  rect: (id: string) => Rect,
): Map<string, BarAnchor> {
  const center = ({ x, y, width, height }: Rect): Point => ({
    x: x + width / 2,
    y: y + height / 2,
  });
  const along = (r: Rect) => (sideways ? center(r).x : center(r).y);
  const across = (r: Rect) => (sideways ? center(r).y : center(r).x);
  const sides = sideways ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const bySide = new Map<BarAnchor['side'], BarEnd[]>(sides.map((side) => [side, []]));
  for (const end of ends) {
    const difference = along(rect(end.other)) - along(box);
    const behind = difference < 0 || (difference === 0 && !end.out);
    bySide.get(sides[behind ? 0 : 1])!.push(end);
  }
  const anchors = new Map<string, BarAnchor>();
  for (const [side, members] of bySide) {
    members.sort((a, b) => across(rect(a.other)) - across(rect(b.other)));
    members.forEach((end, index) => {
      const share = (index + 1) / (members.length + 1);
      const point = sideways
        ? {
            x: side === 'left' ? box.x : box.x + box.width,
            y: Math.round(box.y + share * box.height),
          }
        : {
            x: Math.round(box.x + share * box.width),
            y: side === 'top' ? box.y : box.y + box.height,
          };
      anchors.set(end.key, { side, point });
    });
  }
  return anchors;
}
