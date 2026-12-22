// Which of many rectangles something runs into, without looking at all of them.

import type { Rect } from '@gravionlabs/cartouche-format';

/** The side of a cell of the grid, about the size of a card. */
const CELL = 256;
/** More rows than any drawing has, to number the cells. */
const ROWS = 1 << 20;

/** The most cells a rectangle is listed in; a larger one is looked at by every question. */
const MOST_CELLS = 64;

/**
 * Rectangles sorted into a grid: each is listed in every cell it reaches into or touches. Positions
 * can be anything a file says, so the work does not grow with the distances: a rectangle of many
 * cells is kept in a list of its own, and a box of more cells than there are rectangles is compared
 * with all of them.
 */
export class RectIndex {
  private readonly all: Rect[] = [];
  private readonly large: Rect[] = [];
  private readonly cells = new Map<number, Rect[]>();

  constructor(rects: readonly Rect[] = []) {
    for (const rect of rects) this.add(rect);
  }

  add(rect: Rect): void {
    this.all.push(rect);
    const span = spanOf(rect);
    if (!span || span.count > MOST_CELLS) {
      this.large.push(rect);
      return;
    }
    someCell(span, (key) => {
      const cell = this.cells.get(key);
      if (cell) cell.push(rect);
      else this.cells.set(key, [rect]);
      return false;
    });
  }

  /** Whether any rectangle has a part of its inside in common with `box`. */
  overlaps(box: Rect): boolean {
    return this.someList(box, (rects) => rects.some((r) => overlaps(box, r)));
  }

  /** Every rectangle that has a part of its inside in common with `box`, added to `found`. */
  collect(box: Rect, found: Set<Rect>): void {
    this.someList(box, (rects) => {
      for (const r of rects) if (overlaps(box, r)) found.add(r);
      return false;
    });
  }

  /**
   * Lists that together hold every rectangle that can overlap `box`, until `stop` says so; whether
   * it did.
   */
  private someList(box: Rect, stop: (rects: readonly Rect[]) => boolean): boolean {
    const span = spanOf(box);
    if (!span || span.count > this.all.length) return stop(this.all);
    return (
      stop(this.large) ||
      someCell(span, (key) => {
        const cell = this.cells.get(key);
        return cell !== undefined && stop(cell);
      })
    );
  }
}

/** The columns and rows of the grid a rectangle reaches, and how many cells those are. */
interface Span {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly low: number;
  readonly count: number;
}

/** Nothing for a rectangle so far off that its cells cannot be counted one by one. */
function spanOf({ x, y, width, height }: Rect): Span | undefined {
  const left = Math.floor(x / CELL);
  const right = Math.floor((x + width) / CELL);
  const top = Math.floor(y / CELL);
  const low = Math.floor((y + height) / CELL);
  if (![left, right, top, low].every(Number.isSafeInteger)) return undefined;
  return { left, right, top, low, count: (right - left + 1) * (low - top + 1) };
}

/** The cells of a span, until `stop` says so; whether it did. */
function someCell({ left, right, top, low }: Span, stop: (key: number) => boolean): boolean {
  for (let column = left; column <= right; column++) {
    for (let row = top; row <= low; row++) {
      if (stop(column * ROWS + row)) return true;
    }
  }
  return false;
}

/** Whether two rectangles overlap; along a border is not. */
export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
