import type { Rect } from '@gravionlabs/cartouche-format';

/** A free area smaller than this share of the view, in one direction, is not worth moving into. */
const USABLE = 1 / 4;

/**
 * Where in a view of this size an element of `size` is best shown: the largest rectangle that no
 * panel overlaps and that holds it. Panels and the result are relative to the top left corner of
 * the view. If it fits nowhere, the largest free rectangle; if the panels leave no usable one, the
 * whole view.
 */
export function freeArea(
  view: { readonly width: number; readonly height: number },
  panels: readonly Rect[],
  size: { readonly width: number; readonly height: number },
): Rect {
  const whole = { x: 0, y: 0, width: view.width, height: view.height };
  const free = freeRects(view, panels);
  const largest = (areas: readonly Rect[]): Rect | undefined =>
    [...areas].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return (
    largest(free.filter((a) => a.width >= size.width && a.height >= size.height)) ??
    largest(
      free.filter((a) => a.width >= view.width * USABLE && a.height >= view.height * USABLE),
    ) ??
    whole
  );
}

/** The rectangles of a view of this size that no panel overlaps, the largest ones among them. */
export function freeRects(
  view: { readonly width: number; readonly height: number },
  panels: readonly Rect[],
): Rect[] {
  // The sides of a largest free rectangle are sides of the view or of a panel.
  const sides = (max: number, of: readonly number[]) =>
    [...new Set([0, max, ...of.map((at) => Math.min(Math.max(at, 0), max))])].sort((a, b) => a - b);
  const xs = sides(
    view.width,
    panels.flatMap((p) => [p.x, p.x + p.width]),
  );
  const ys = sides(
    view.height,
    panels.flatMap((p) => [p.y, p.y + p.height]),
  );
  const free: Rect[] = [];
  for (const [i, left] of xs.entries()) {
    for (const right of xs.slice(i + 1)) {
      for (const [j, top] of ys.entries()) {
        for (const bottom of ys.slice(j + 1)) {
          const overlaps = panels.some(
            (p) => left < p.x + p.width && right > p.x && top < p.y + p.height && bottom > p.y,
          );
          if (!overlaps) free.push({ x: left, y: top, width: right - left, height: bottom - top });
        }
      }
    }
  }
  return free;
}
