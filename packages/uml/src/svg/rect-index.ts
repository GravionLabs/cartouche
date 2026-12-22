// Which of many rectangles something runs into, without looking at all of them.

import type { Rect } from '@gravionlabs/cartouche-format';

/** The side of a cell of the grid, about the size of a card. */
const CELL = 256;
/** More rows than any drawing has, to number the cells. */
const ROWS = 1 << 20;

/** Rectangles sorted into a grid: each is listed in every cell it reaches into or touches. */
export class RectIndex {
  private readonly cells = new Map<number, Rect[]>();

  constructor(rects: readonly Rect[] = []) {
    for (const rect of rects) this.add(rect);
  }

  add(rect: Rect): void {
    this.visit(rect, (key) => {
      const cell = this.cells.get(key);
      if (cell) cell.push(rect);
      else this.cells.set(key, [rect]);
      return false;
    });
  }

  /** Whether any rectangle has a part of its inside in common with `box`. */
  overlaps(box: Rect): boolean {
    return this.visit(box, (key) => this.cells.get(key)?.some((r) => overlaps(box, r)) ?? false);
  }

  /** Every rectangle that has a part of its inside in common with `box`, added to `found`. */
  collect(box: Rect, found: Set<Rect>): void {
    this.visit(box, (key) => {
      for (const r of this.cells.get(key) ?? []) if (overlaps(box, r)) found.add(r);
      return false;
    });
  }

  /** The cells of a rectangle, until `stop` says so; whether it did. */
  private visit({ x, y, width, height }: Rect, stop: (key: number) => boolean): boolean {
    const right = Math.floor((x + width) / CELL);
    const low = Math.floor((y + height) / CELL);
    for (let column = Math.floor(x / CELL); column <= right; column++) {
      for (let row = Math.floor(y / CELL); row <= low; row++) {
        if (stop(column * ROWS + row)) return true;
      }
    }
    return false;
  }
}

/** Whether two rectangles overlap; along a border is not. */
export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
