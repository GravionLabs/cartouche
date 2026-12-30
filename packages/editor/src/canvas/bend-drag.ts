// Where the handles of the bends of a line stand, and what a drag of one makes of the bends. Without
// the DOM, so that it can be tested.
import { bendInserted, bendMoved, roundPoint } from '@gravionlabs/cartouche-format';
import { insertPoint } from './canvas-lines';
import type { CanvasConnection, CanvasPoint } from './canvas-model';
import { alongRoute } from './connection-lines';
import { onDot } from './grid-preference';

/** The side of the square a handle takes on the screen, at every zoom (WCAG 2.5.8). */
export const HANDLE_SIZE = 24;

export interface BendHandle {
  readonly key: string;
  /** The bend it is on, or the one before which it adds one. */
  readonly index: number;
  /** It is in the middle of a piece, between two bends or a bend and an end, and adds a bend. */
  readonly adds: boolean;
  readonly at: CanvasPoint;
}

export const bendKey = (index: number): string => `bend-${index}`;

/**
 * The handles of a line, in its order: one in the middle of each piece, clear of the texts of the
 * line, and one on each bend.
 */
export function bendHandles(
  { path = [], texts, bends = [] }: CanvasConnection,
  scale: number,
): readonly BendHandle[] {
  const middles = piecesOf(path, bends).map((piece, index) => ({
    key: `middle-${index}`,
    index,
    adds: true,
    at: insertPoint(piece, texts, HANDLE_SIZE / scale),
  }));
  return middles.flatMap((middle, index) => {
    const at = bends[index];
    return at ? [middle, { key: bendKey(index), index, adds: false, at }] : [middle];
  });
}

/** The path cut at its bends; it passes them in their order. */
function piecesOf(path: readonly CanvasPoint[], bends: readonly CanvasPoint[]) {
  const pieces: (readonly CanvasPoint[])[] = [];
  let rest = path;
  for (const bend of bends) {
    const cut = segmentAt(rest, bend);
    pieces.push([...rest.slice(0, cut), bend]);
    rest = [bend, ...rest.slice(cut)];
  }
  return [...pieces, rest];
}

/** The index of the end of the first segment through the point, or else of the nearest one. */
function segmentAt(path: readonly CanvasPoint[], point: CanvasPoint): number {
  let best = { distance: Infinity, index: path.length };
  for (let index = 1; index < path.length; index++) {
    const { dx, dy } = alongRoute(path.slice(index - 1, index + 1), point);
    const [from, to] = [path[index - 1]!, path[index]!];
    // `alongRoute` says nothing about a segment without a length.
    const distance =
      from.x === to.x && from.y === to.y
        ? Math.hypot(point.x - from.x, point.y - from.y)
        : Math.hypot(dx, dy);
    if (distance < best.distance) best = { distance, index };
  }
  return best.index;
}

/** The bends with that of the handle at this point, or with snapping on the dot next to it. */
export function bendsWith(
  bends: readonly CanvasPoint[],
  { index, adds }: BendHandle,
  { x, y }: CanvasPoint,
  gap?: number,
): readonly CanvasPoint[] {
  const at = gap === undefined ? { x, y } : { x: onDot(x, gap), y: onDot(y, gap) };
  return (adds ? bendInserted : bendMoved)(bends, index, at);
}

/**
 * The bends after the handle was dragged between two points of the window, at this zoom. The same
 * list when it is back where it was.
 */
export function draggedBends(
  bends: readonly CanvasPoint[],
  handle: BendHandle,
  from: CanvasPoint,
  to: CanvasPoint,
  scale: number,
  gap?: number,
): readonly CanvasPoint[] {
  const by = { x: (to.x - from.x) / scale, y: (to.y - from.y) / scale };
  const { x, y } = roundPoint(by);
  if (x === 0 && y === 0) return bends;
  return bendsWith(bends, handle, { x: handle.at.x + by.x, y: handle.at.y + by.y }, gap);
}
