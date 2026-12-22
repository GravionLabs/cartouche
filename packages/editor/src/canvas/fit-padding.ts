/**
 * Free space on each side of a fitted diagram, in px on the screen. Above and below it is more than
 * the floating toolbar of the editor takes at the bottom, so that nothing lies under it.
 */
export const FIT_ROOM = { x: 24, y: 80 };

/** Free space between a panel at the top and a fitted diagram, in px on the screen. */
const PANEL_GAP = 8;

/**
 * `FIT_ROOM`, made higher when a panel at the top of the canvas reaches further down, so that it
 * covers nothing. `top` is that of the canvas on the screen, `panels` where the panels are.
 */
export function fitRoom(top: number, panels: readonly { readonly bottom: number }[]): Room {
  const below = panels.map(({ bottom }) => bottom - top + PANEL_GAP);
  return { x: FIT_ROOM.x, y: Math.max(FIT_ROOM.y, ...below) };
}

interface Room {
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * The padding to give `fitToScreen` of f-flow, so that `room` stays free on each side. f-flow takes it as the
 * sum of both sides in coordinates of the diagram, so it grows as the zoom of the fit shrinks.
 * `area` is the canvas on the screen, `diagram` the bounds of the nodes at 100 %.
 */
export function fitPadding(
  area: Size,
  diagram: Size,
  room: Room = FIT_ROOM,
): { x: number; y: number } {
  const scale = Math.min(
    1,
    (area.width - 2 * room.x) / diagram.width,
    (area.height - 2 * room.y) / diagram.height,
  );
  // Nothing measured yet, or a canvas smaller than the room: as at 100 %.
  const usable = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return { x: (2 * room.x) / usable, y: (2 * room.y) / usable };
}
