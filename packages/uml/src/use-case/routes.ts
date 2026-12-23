// The line of each relation: straight, from outline to outline.

import {
  byPair,
  leaving,
  LOOP,
  type Outline,
  overlaps,
  PARALLEL_GAP,
  pairOf,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { CLASS_MARKERS } from '../class/markers';
import type { UseCaseElement, UseCaseRelation } from './model';
import { actorFigure, actorRows } from './size';

/** What of an element a line ends at: an ellipse, the figure of an actor or the frame of a system. */
function shapeOf({ type }: UseCaseElement, rect: Rect): { shape: Outline; box: Rect } {
  if (type === 'use-case') return { shape: 'ellipse', box: rect };
  return { shape: 'rect', box: type === 'actor' ? actorFigure(rect) : rect };
}

const center = ({ x, y, width, height }: Rect): Point => ({ x: x + width / 2, y: y + height / 2 });

/** The box around the marker at the end of a line that comes from the direction of `from`. */
function markerBox(end: Point, from: Point, to: Point): Rect {
  // The triangle is the largest of the markers.
  const { refX, height } = CLASS_MARKERS.triangle;
  const length = Math.hypot(from.x - to.x, from.y - to.y) || 1;
  const back = { x: (from.x - to.x) / length, y: (from.y - to.y) / length };
  const base = { x: end.x + back.x * refX, y: end.y + back.y * refX };
  const half = height / 2;
  const xs = [end.x, base.x - back.y * half, base.x + back.y * half];
  const ys = [end.y, base.y + back.x * half, base.y - back.x * half];
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
}

/**
 * Where a line with a marker ends at an actor: at the figure, unless the name, which is drawn over
 * the line, would cover the marker. Then the line ends earlier, outside of the name.
 */
function markedEnd(
  element: UseCaseElement,
  rect: Rect,
  inner: Point,
  outer: Point,
): Point | undefined {
  if (element.type !== 'actor') return undefined;
  const figure = actorFigure(rect);
  const rows = actorRows(element, rect);
  const atFigure = leaving('rect', figure, inner, outer);
  if (!overlaps(markerBox(atFigure, outer, inner), rows)) return atFigure;
  const width = Math.max(figure.width, rows.width);
  const both = { x: rect.x + (rect.width - width) / 2, y: rect.y, width, height: rect.height };
  return leaving('rect', both, inner, outer);
}

/** Whether one rectangle lies in the other. */
const inside = (a: Rect, b: Rect): boolean =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/**
 * The line of each relation by its id, from the outline of `from` to that of `to`; lines between the
 * same two elements run beside each other. From an element to itself it is a loop, and between a use
 * case and the system it lies in a level line to the nearer side. A relation from or to an unknown
 * element has none.
 */
export function useCaseRoutes(
  elements: readonly UseCaseElement[],
  relations: readonly UseCaseRelation[],
  rects: ReadonlyMap<string, Rect>,
): Map<string, readonly Point[]> {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const known = relations.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const pairs = byPair(known);
  return new Map(
    known.map((relation) => {
      const pair = pairs.get(pairOf(relation))!;
      const index = pair.indexOf(relation);
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      const { from, to } = relation;
      const ends = [from, to].map((id) => ({
        element: byId.get(id)!,
        rect: rects.get(id)!,
        ...shapeOf(byId.get(id)!, rects.get(id)!),
      }));
      const [a, b] = ends as [(typeof ends)[number], (typeof ends)[number]];
      if (from === to) return [relation.id, loop(a.shape, a.box, index)];

      const holder = [a, b].find(
        (end) =>
          end.element.type === 'system' &&
          inside((end === a ? b : a).rect, end.rect) &&
          (end === a ? b : a).element.type !== 'system',
      );
      if (holder) {
        const inner = holder === a ? b : a;
        const middle = center(inner.box);
        const frame = holder.box;
        const left = middle.x - frame.x <= frame.x + frame.width - middle.x;
        const y = middle.y + offset;
        const at = { x: middle.x, y };
        const outer = { x: left ? frame.x : frame.x + frame.width, y };
        const near = leaving(inner.shape, inner.box, at, outer);
        return [relation.id, holder === a ? [outer, near] : [near, outer]];
      }

      // Aside of the line between the middles, to the same side for both directions of a pair.
      const [first, second] = from < to ? [a, b] : [b, a];
      const one = center(first.box);
      const other = center(second.box);
      const length = Math.hypot(other.x - one.x, other.y - one.y) || 1;
      const shift = {
        x: (-(other.y - one.y) / length) * offset,
        y: ((other.x - one.x) / length) * offset,
      };
      const aim = ({ box }: typeof a): Point => {
        const { x, y } = center(box);
        return { x: x + shift.x, y: y + shift.y };
      };
      // All but an association has a marker at `to`.
      const marked =
        relation.kind === 'association' ? undefined : markedEnd(b.element, b.rect, aim(b), aim(a));
      return [
        relation.id,
        [
          leaving(a.shape, a.box, aim(a), aim(b)),
          marked ?? leaving(b.shape, b.box, aim(b), aim(a)),
        ],
      ];
    }),
  );
}

/** Out of the right side and back into the top. */
function loop(shape: Outline, box: Rect, index: number): Point[] {
  const reach = LOOP + index * PARALLEL_GAP;
  const middle = center(box);
  const right = box.x + box.width + reach;
  const top = box.y - reach;
  const y = box.y + box.height / 3;
  const x = box.x + (box.width * 2) / 3;
  const leave = leaving(shape, box, { x: middle.x, y }, { x: right, y });
  const enter = leaving(shape, box, { x, y: middle.y }, { x, y: top });
  return [leave, { x: right, y: leave.y }, { x: right, y: top }, { x: enter.x, y: top }, enter];
}
