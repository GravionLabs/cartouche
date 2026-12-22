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

/**
 * The factor, at most 1, to shrink something of this size by so that a usable free area of the view
 * holds it. Without a usable one, what makes it as narrow as the view.
 */
export function shrinkToFree(
  view: { readonly width: number; readonly height: number },
  panels: readonly Rect[],
  size: { readonly width: number; readonly height: number },
): number {
  const factors = freeRects(view, panels)
    .filter((a) => a.width >= view.width * USABLE && a.height >= view.height * USABLE)
    .map((a) => Math.min(1, a.width / size.width, a.height / size.height));
  return factors.length > 0 ? Math.max(...factors) : Math.min(1, view.width / size.width);
}

/**
 * The center and top nearest to `at` where a box of this size lies in the view and under no panel;
 * `at` itself where there is no such place.
 */
export function nearestFree(
  view: { readonly width: number; readonly height: number },
  panels: readonly Rect[],
  size: { readonly width: number; readonly height: number },
  at: { readonly x: number; readonly y: number },
): { x: number; y: number } {
  const within = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  const away = (place: { x: number; y: number }) =>
    Math.abs(place.x - at.x) + Math.abs(place.y - at.y);
  const places = freeRects(view, panels)
    .filter((a) => a.width >= size.width && a.height >= size.height)
    .map((a) => ({
      x: within(at.x, a.x + size.width / 2, a.x + a.width - size.width / 2),
      y: within(at.y, a.y, a.y + a.height - size.height),
    }));
  return places.sort((a, b) => away(a) - away(b))[0] ?? { ...at };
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
