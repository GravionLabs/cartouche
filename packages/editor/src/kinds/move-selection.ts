// Alt with an arrow moves what is selected by one step of the grid, in the kinds with cards.
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import type { CanvasMove } from '../canvas/canvas-model';
import type { DocumentStore } from '../documents/document-store';
import { type NestedElement, outermostOf, union } from './nested-changes';

export interface MovableSelection<D, E extends NestedElement> {
  readonly store: DocumentStore<D>;
  readonly ids: readonly string[];
  readonly elements: (diagram: D) => readonly E[];
  /** Where the layout draws each element. */
  readonly rects: (diagram: D) => ReadonlyMap<string, Rect>;
  /** Stores the moves as those of a drag without a pointer, with what else is to be told. */
  readonly move: (
    diagram: D,
    moves: readonly CanvasMove[],
  ) => { readonly diagram: D; readonly message?: string };
  /** What a screen reader calls one element, and several. */
  readonly nameOf: (element: E) => string;
  readonly things: string;
  readonly reveal: (rect: Rect) => void;
  readonly announce: (message: string) => void;
}

/**
 * Moves the selected elements, with those inside them, as one step of undo. Nothing happens without
 * a selected element or while the document is locked.
 */
export function moveSelection<D, E extends NestedElement>(
  key: string,
  step: number,
  selection: MovableSelection<D, E>,
): void {
  const { store, ids, elements, rects, move, nameOf, things, reveal, announce } = selection;
  const direction = key.slice('Arrow'.length).toLowerCase();
  const by: Point = {
    x: direction === 'left' ? -step : direction === 'right' ? step : 0,
    y: direction === 'up' ? -step : direction === 'down' ? step : 0,
  };
  const before = store.model();
  const moved = outermostOf(elements(before), ids);
  if (moved.length === 0) return;
  const from = rects(before);
  let message: string | undefined;
  store.apply((diagram) => {
    const result = move(
      diagram,
      moved.map((id) => {
        const { x, y } = from.get(id)!;
        return { id, position: { x: x + by.x, y: y + by.y } };
      }),
    );
    message = result.message;
    return result.diagram;
  });
  const after = store.model();
  if (after === before) return;
  const to = rects(after);
  reveal(union(moved.map((id) => to.get(id)!)));
  const what =
    moved.length === 1
      ? nameOf(elements(after).find((element) => element.id === moved[0])!)
      : `${moved.length} ${things}`;
  announce(message ?? `${what} moved ${direction}`);
}
