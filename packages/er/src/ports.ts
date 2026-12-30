// Where the lines of the relationships start and end on the cards: no two signs on one spot.

import { LOOP, PARALLEL_GAP, straightRoutes } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { SIGN } from './markers';
import type { Relationship } from './model';

/** How far apart the middles of two signs on one side of a card are. */
const PORT_GAP = SIGN.across + 2;
/** How near to a corner the middle of a sign comes. */
const CORNER_GAP = SIGN.across / 2 + 1;

type Side = 'top' | 'bottom' | 'left' | 'right';

/** One end of a line between two cards, on one side of the card `id`. */
interface End {
  readonly id: string;
  readonly side: Side;
  readonly point: Point;
  /**
   * Where the next bend or else the other card is, along the side: the ends are put in this order, so
   * lines cross less.
   */
  readonly towards: number;
  readonly put: (point: Point) => void;
}

/**
 * The line of each relationship between known entities, from the border of `from` to the border of
 * `to`. It starts out straight from middle to middle, or over its bends; ends that would share a side
 * of a card move apart. A relationship of an entity to itself is a loop around its top right corner,
 * each further one around the one before.
 */
export function relationshipRoutes(
  relationships: readonly Relationship[],
  cards: ReadonlyMap<string, Rect>,
): Map<string, readonly Point[]> {
  const routes = straightRoutes(relationships, cards);
  const loops = new Map<string, number>();
  const ends: End[] = [];
  for (const { id, from, to } of relationships) {
    const route = routes.get(id);
    if (!route) continue;
    if (from === to) {
      const index = loops.get(from) ?? 0;
      loops.set(from, index + 1);
      routes.set(id, loop(cards.get(from)!, index));
      continue;
    }
    const line = [...route];
    const last = line.length - 1;
    routes.set(id, line);
    for (const [at, card, next, other] of [
      [0, from, line[1]!, to],
      [last, to, line[last - 1]!, from],
    ] as const) {
      const point = line[at]!;
      const side = sideOf(point, cards.get(card)!);
      const { x, y } = last > 1 ? next : middleOf(cards.get(other)!);
      const towards = side === 'top' || side === 'bottom' ? x : y;
      ends.push({ id: card, side, point, towards, put: (moved) => (line[at] = moved) });
    }
  }

  const sides = new Map<string, End[]>();
  for (const end of ends) {
    const key = JSON.stringify([end.id, end.side]);
    const side = sides.get(key);
    if (side) side.push(end);
    else sides.set(key, [end]);
  }
  for (const side of sides.values()) spread(side, cards.get(side[0]!.id)!, loops);
  return routes;
}

/** Moves the ends on one side of a card as little as needed to keep their signs apart. */
function spread(ends: End[], card: Rect, loops: ReadonlyMap<string, number>): void {
  const { id, side } = ends[0]!;
  const flat = side === 'top' || side === 'bottom';
  // The loops take the top right corner.
  const count = loops.get(id) ?? 0;
  const taken = count > 0 ? CORNER_GAP + (count - 1) * PARALLEL_GAP + PORT_GAP : CORNER_GAP;
  let low = (flat ? card.x : card.y) + (side === 'right' ? taken : CORNER_GAP);
  let high =
    (flat ? card.x + card.width : card.y + card.height) - (side === 'top' ? taken : CORNER_GAP);
  // More loops than the side holds: they cannot be kept clear of.
  if (high < low) [low, high] = [high, low];
  // On a side too short for all of them, as far apart as it allows.
  const gap = Math.min(PORT_GAP, (high - low) / Math.max(1, ends.length - 1));
  const along = ({ x, y }: Point) => (flat ? x : y);
  ends.sort((a, b) => a.towards - b.towards || along(a.point) - along(b.point));
  const places = ends.map(({ point }) => Math.min(high, Math.max(low, along(point))));
  for (let i = 1; i < places.length; i++) places[i] = Math.max(places[i]!, places[i - 1]! + gap);
  places[places.length - 1] = Math.min(places[places.length - 1]!, high);
  for (let i = places.length - 2; i >= 0; i--)
    places[i] = Math.min(places[i]!, places[i + 1]! - gap);
  ends.forEach((end, i) => {
    const place = Math.round(places[i]!) + 0;
    end.put(flat ? { x: place, y: end.point.y } : { x: end.point.x, y: place });
  });
}

const middleOf = ({ x, y, width, height }: Rect): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

/** The side of a card a point of its border is on; at a corner the top or bottom one. */
function sideOf({ x, y }: Point, card: Rect): Side {
  if (y <= card.y) return 'top';
  if (y >= card.y + card.height) return 'bottom';
  return x <= card.x ? 'left' : 'right';
}

/** Out of the right side and back into the top. */
function loop({ x, y, width }: Rect, index: number): Point[] {
  const reach = LOOP + index * PARALLEL_GAP;
  const from = CORNER_GAP + index * PARALLEL_GAP;
  const leave = { x: x + width, y: y + from };
  const enter = { x: x + width - from, y };
  return [
    leave,
    { x: leave.x + reach, y: leave.y },
    { x: leave.x + reach, y: y - reach },
    { x: enter.x, y: y - reach },
    enter,
  ];
}
