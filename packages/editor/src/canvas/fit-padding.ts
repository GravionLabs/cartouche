/**
 * Free space on each side of a fitted diagram, in px on the screen. Above and below it is more than
 * the floating toolbar of the editor takes at the bottom, so that nothing lies under it.
 */
export const FIT_ROOM = { x: 24, y: 80 };

interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * The padding to give `fitToScreen` of f-flow, so that `FIT_ROOM` stays free. f-flow takes it as the
 * sum of both sides in coordinates of the diagram, so it grows as the zoom of the fit shrinks.
 * `area` is the canvas on the screen, `diagram` the bounds of the nodes at 100 %.
 */
export function fitPadding(area: Size, diagram: Size): { x: number; y: number } {
  const scale = Math.min(
    1,
    (area.width - 2 * FIT_ROOM.x) / diagram.width,
    (area.height - 2 * FIT_ROOM.y) / diagram.height,
  );
  // Nothing measured yet, or a canvas smaller than the room: as at 100 %.
  const usable = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return { x: (2 * FIT_ROOM.x) / usable, y: (2 * FIT_ROOM.y) / usable };
}
