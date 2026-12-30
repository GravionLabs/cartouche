import type { CanvasMove, CanvasPoint } from './canvas-model';
import { onDot } from './grid-preference';

/**
 * Where a drag ends with snapping: all moved on by what puts the top left corner of the pressed
 * element on a dot of the grid. `undefined` when nothing moves then; a drag that ends where the
 * pressed element already was is none, also when that is between the dots.
 */
export function snapped(
  moves: readonly CanvasMove[],
  pressed: string,
  elements: readonly { readonly id: string; readonly position: CanvasPoint }[],
  gap: number,
): readonly CanvasMove[] | undefined {
  const held = moves.find(({ id }) => id === pressed)?.position;
  if (!held) return moves;
  const before = new Map(elements.map((e) => [e.id, e.position]));
  const stays = (id: string, { x, y }: CanvasPoint) => {
    const from = before.get(id);
    return !!from && Math.round(x) === Math.round(from.x) && Math.round(y) === Math.round(from.y);
  };
  if (stays(pressed, held)) return undefined;
  const shift = { x: onDot(held.x, gap) - held.x, y: onDot(held.y, gap) - held.y };
  const all = moves.map((move) => ({
    ...move,
    position: { x: move.position.x + shift.x, y: move.position.y + shift.y },
  }));
  return all.every(({ id, position }) => stays(id, position)) ? undefined : all;
}
