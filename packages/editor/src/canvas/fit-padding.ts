import type { Rect } from '@gravionlabs/cartouche-format';
import { freeRects } from './free-area';

/**
 * Free space on each side of a fitted diagram, in px on the screen. Above and below it is more than
 * the floating toolbar of the editor takes at the bottom, so that nothing lies under it.
 */
export const FIT_ROOM = { x: 24, y: 80 };

/** Free space between a panel and a fitted diagram, in px on the screen. */
const PANEL_GAP = 8;

/** A diagram is not fitted beside panels into less than this share of the width of the canvas. */
const USABLE = 1 / 4;

interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * The padding to give `fitToScreen` of f-flow, so that `FIT_ROOM` stays free on each side. f-flow
 * takes it as the sum of both sides in coordinates of the diagram, so it grows as the zoom of the
 * fit shrinks. `area` is the canvas on the screen, `diagram` the bounds of the nodes at 100 %.
 */
export function fitPadding(area: Size, diagram: Size): { x: number; y: number } {
  const scale = fitScale(area.width - 2 * FIT_ROOM.x, area.height - 2 * FIT_ROOM.y, diagram);
  return { x: (2 * FIT_ROOM.x) / scale, y: (2 * FIT_ROOM.y) / scale };
}

/** Whether a panel, relative to the canvas, reaches into where a centered fit puts the diagram. */
export function inTheWay(area: Size, panels: readonly Rect[]): boolean {
  return panels.some(
    (p) =>
      p.x - PANEL_GAP < area.width - FIT_ROOM.x &&
      p.x + p.width + PANEL_GAP > FIT_ROOM.x &&
      p.y - PANEL_GAP < area.height - FIT_ROOM.y &&
      p.y + p.height + PANEL_GAP > FIT_ROOM.y,
  );
}

/**
 * The view of a fitted diagram that lies under no panel, which `fitToScreen` cannot give: it keeps
 * the same room on opposite sides. The diagram takes the free rectangle where it is largest, as
 * near to the middle of the canvas as that allows. `panels` are relative to the canvas, `diagram`
 * is in coordinates of the diagram, `position` where their origin goes on the canvas. Where the
 * panels leave nothing free, the room at the bottom is given up, and after that the panels are not
 * heeded.
 */
export function fitAround(
  area: Size,
  diagram: Rect,
  panels: readonly Rect[],
): { scale: number; position: { x: number; y: number } } {
  const inner = {
    width: area.width - 2 * FIT_ROOM.x,
    height: area.height - 2 * FIT_ROOM.y,
  };
  const free = (height: number) =>
    freeRects(
      { width: inner.width, height },
      panels.map((p) => ({
        x: p.x - PANEL_GAP - FIT_ROOM.x,
        y: p.y - PANEL_GAP - FIT_ROOM.y,
        width: p.width + 2 * PANEL_GAP,
        height: p.height + 2 * PANEL_GAP,
      })),
    ).filter((rect) => rect.width >= area.width * USABLE);
  let rects = free(inner.height);
  if (rects.length === 0) rects = free(area.height - FIT_ROOM.y);
  if (rects.length === 0) rects = [{ x: 0, y: 0, ...inner }];

  const places = rects.map((rect) => {
    const scale = fitScale(rect.width, rect.height, diagram);
    const width = diagram.width * scale;
    const height = diagram.height * scale;
    const x = within((area.width - width) / 2, FIT_ROOM.x + rect.x, rect.width - width);
    const y = within((area.height - height) / 2, FIT_ROOM.y + rect.y, rect.height - height);
    const off = Math.hypot(x + width / 2 - area.width / 2, y + height / 2 - area.height / 2);
    return { scale, x, y, off };
  });
  const largest = Math.max(...places.map(({ scale }) => scale));
  const best = places
    .filter(({ scale }) => scale > largest - 1e-9)
    .sort((a, b) => a.off - b.off)[0]!;
  return {
    scale: best.scale,
    position: { x: best.x - diagram.x * best.scale, y: best.y - diagram.y * best.scale },
  };
}

/** The value in the span from `from` that is `length` long, nearest to the one given. */
function within(value: number, from: number, length: number): number {
  return Math.min(Math.max(value, from), from + Math.max(length, 0));
}

/** The zoom that shows the diagram in the free space, at most 100 %. */
function fitScale(width: number, height: number, diagram: Size): number {
  const scale = Math.min(1, width / diagram.width, height / diagram.height);
  // Nothing measured yet, or a canvas smaller than the room: as at 100 %.
  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}
