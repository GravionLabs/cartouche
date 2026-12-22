/**
 * Free space on each side of a fitted diagram, in px on the screen. Above and below it is more than
 * the floating toolbar of the editor takes at the bottom, so that nothing lies under it.
 */
export const FIT_ROOM = { x: 24, y: 80 };

/** Free space between a panel at the top and a fitted diagram, in px on the screen. */
const PANEL_GAP = 8;

/**
 * The room to keep free above a fitted diagram: that of `FIT_ROOM`, or more when a panel at the top
 * of the canvas reaches further down. `top` is that of the canvas on the screen, `panels` where the
 * panels are.
 */
export function fitTop(top: number, panels: readonly { readonly bottom: number }[]): number {
  return Math.max(FIT_ROOM.y, ...panels.map(({ bottom }) => bottom - top + PANEL_GAP));
}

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

/**
 * The view of a fitted diagram with more room above than below, which `fitToScreen` cannot give: it
 * keeps the same on both sides. `diagram` is in coordinates of the diagram, `position` where their
 * origin goes on the canvas. Where `top` leaves nothing for the room at the bottom, that room is
 * given up, so that the diagram stays below the panel.
 */
export function fitBelow(
  area: Size,
  diagram: Size & { readonly x: number; readonly y: number },
  top: number,
): { scale: number; position: { x: number; y: number } } {
  const bottom = area.height - top > FIT_ROOM.y ? FIT_ROOM.y : 0;
  const height = area.height - top - bottom;
  const scale = fitScale(area.width - 2 * FIT_ROOM.x, height, diagram);
  return {
    scale,
    position: {
      x: (area.width - diagram.width * scale) / 2 - diagram.x * scale,
      y: top + Math.max(0, height - diagram.height * scale) / 2 - diagram.y * scale,
    },
  };
}

/** The zoom that shows the diagram in the free space, at most 100 %. */
function fitScale(width: number, height: number, diagram: Size): number {
  const scale = Math.min(1, width / diagram.width, height / diagram.height);
  // Nothing measured yet, or a canvas smaller than the room: as at 100 %.
  return scale > 0 && Number.isFinite(scale) ? scale : 1;
}
