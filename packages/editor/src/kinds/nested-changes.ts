// What the gestures on a canvas do to elements that lie in others, for whatever kind has them.
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-uml';
import type { CanvasMove } from '../canvas/canvas-model';

export interface NestedElement {
  readonly id: string;
  /** The id of the element this one lies in. */
  readonly parent?: string;
  readonly position?: Point;
}

/** The ids of the elements that others lie in; none of a circle of parents, as in layout and SVG. */
export function holdersOf(elements: readonly NestedElement[]): ReadonlySet<string> {
  return new Set(nestingOf(elements).childrenOf.keys());
}

/**
 * The elements with the positions `at` gives; one without keeps what it has. The list itself when
 * nothing changes.
 */
export function placeElements<T extends NestedElement>(
  elements: readonly T[],
  at: (element: T) => Point | undefined,
): readonly T[] {
  let differs = false;
  const placed = elements.map((element) => {
    const point = at(element);
    if (!point) return element;
    // A position the element has already stays as it is.
    if (element.position && element.position.x === point.x && element.position.y === point.y) {
      return element;
    }
    differs = true;
    return { ...element, position: { x: point.x, y: point.y } };
  });
  return differs ? placed : elements;
}

/**
 * Stores where elements were moved to; `rects` is where they are drawn. An element that others lie
 * in has no position, so a move of it moves those inside; f-flow may report only it, as for a move
 * with the keyboard. The automatic layout would arrange the rest anew around what has a position, so
 * the first move also stores where everything else is.
 */
export function movedElements<T extends NestedElement>(
  elements: readonly T[],
  rects: ReadonlyMap<string, Rect>,
  moves: readonly CanvasMove[],
): readonly T[] {
  const ids = new Set(elements.map(({ id }) => id));
  const moved = new Map(
    moves.flatMap(({ id, position }): [string, Point][] => {
      const rect = rects.get(id);
      const to = { x: Math.round(position.x), y: Math.round(position.y) };
      return ids.has(id) && rect && (to.x !== rect.x || to.y !== rect.y) ? [[id, to]] : [];
    }),
  );
  if (moved.size === 0) return elements;

  const holders = holdersOf(elements);
  const nesting = nestingOf(elements);
  return placeElements(elements, ({ id }) => {
    if (holders.has(id)) return undefined;
    const own = moved.get(id);
    if (own) return own;
    const rect = rects.get(id)!;
    const holder = ancestorsOf(nesting, id).find((at) => moved.has(at));
    if (holder === undefined) return rect;
    const from = rects.get(holder)!;
    const to = moved.get(holder)!;
    return { x: rect.x + to.x - from.x, y: rect.y + to.y - from.y };
  });
}

/**
 * The selected elements that can be aligned and distributed: those of the selection that lie in no
 * other selected one, as they move with it; none unless they all have the same parent.
 */
export function arrangeableIn(
  elements: readonly NestedElement[],
  ids: readonly string[],
): readonly string[] {
  const nesting = nestingOf(elements);
  const chosen = new Set(ids);
  const outer = elements.filter(
    ({ id }) => chosen.has(id) && !ancestorsOf(nesting, id).some((a) => chosen.has(a)),
  );
  const parents = new Set(outer.map(({ id }) => nesting.parentOf.get(id)));
  return parents.size > 1 ? [] : outer.map(({ id }) => id);
}

/** The moves that align or distribute the selection; none for fewer than `least` of them. */
export function arrangingMoves(
  elements: readonly NestedElement[],
  rects: ReadonlyMap<string, Rect>,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): readonly CanvasMove[] {
  const chosen = arrangeableIn(elements, ids);
  if (chosen.length < least) return [];
  const to = places(chosen.map((id) => rects.get(id)!));
  return chosen.map((id, i) => ({ id, position: to[i]! }));
}
