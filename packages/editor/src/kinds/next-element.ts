// What N and Shift+N share in the kinds with a flow: where the menu opens and what is told.
import { type Direction, PASTE_GAP, type Rect } from '@gravionlabs/cartouche-format';
import type { Canvas } from '../canvas/canvas';
import type { CanvasOpenLine } from '../canvas/canvas-model';
import type { NextFrom } from './next-element-button';

/**
 * What is told of the next element; `ends` is whether nothing leads out of the one before it. Without
 * a final period: an element without a name is told so.
 */
export const toldNext =
  (ends: boolean) =>
  (name: string, before: string): string =>
    ends
      ? `${name} added beside ${before}, without a line: nothing leads out of an end`
      : `${name} added after ${before}`;

/**
 * What the "+" is of: the one selected element, unless `followed` has no name for it because nothing
 * may follow it.
 */
export function nextFrom(
  selected: readonly string[],
  direction: Direction = 'top-bottom',
  followed: (id: string) => string | undefined,
  what: string,
): NextFrom | undefined {
  const [id, ...more] = selected;
  if (id === undefined || more.length > 0) return undefined;
  const name = followed(id);
  if (name === undefined) return undefined;
  const after = name.replace(/\s*\n\s*/g, ' ');
  return { id, direction, label: `Add the next ${what} after ${after}` };
}

/**
 * As a line that was let go ahead of the element drawn at `rect`, for the menu of what to add there.
 * The element is brought into view first. `host` is the component with the canvas in it.
 */
export function lineAhead(
  canvas: Canvas,
  host: HTMLElement,
  sourceId: string,
  rect: Rect,
  direction: Direction,
): CanvasOpenLine {
  canvas.reveal(rect, false);
  const { x, y, width, height } = rect;
  const at = {
    'top-bottom': { x: x + width / 2, y: y + height + PASTE_GAP },
    'bottom-top': { x: x + width / 2, y: y - PASTE_GAP },
    'left-right': { x: x + width + PASTE_GAP, y: y + height / 2 },
    'right-left': { x: x - PASTE_GAP, y: y + height / 2 },
  }[direction];
  const view = host.querySelector('cx-canvas')!.getBoundingClientRect();
  const inView = canvas.toView(at);
  return { sourceId, at, point: { x: view.left + inView.x, y: view.top + inView.y } };
}
