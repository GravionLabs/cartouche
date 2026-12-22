// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/viewer/src/view-transform.ts at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** Pan and zoom of the drawing inside the viewer. */
export interface View {
  readonly scale: number;
  /** Where the drawing's top-left corner is, in the viewer's pixels. */
  readonly x: number;
  readonly y: number;
}

export interface Extent {
  readonly width: number;
  readonly height: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;
/** One step of the zoom buttons and keys. */
export const ZOOM_STEP = 1.25;
/** One step of the arrow keys, in pixels. */
export const PAN_STEP = 60;

const clamp = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/**
 * The whole drawing, centered in the viewport without `bottom` pixels at its lower edge, and never
 * larger than its real size.
 */
export function fitView(content: Extent, viewport: Extent, bottom = 0, padding = 16): View {
  if (!content.width || !content.height || !viewport.width || !viewport.height) {
    return { scale: 1, x: 0, y: 0 };
  }
  const height = viewport.height - Math.min(bottom, viewport.height / 2);
  const scale = clamp(
    Math.min(
      1,
      (viewport.width - 2 * padding) / content.width,
      (height - 2 * padding) / content.height,
    ),
  );
  return {
    scale,
    x: (viewport.width - content.width * scale) / 2,
    y: (height - content.height * scale) / 2,
  };
}

/** Zooms by `factor` and keeps the point of the drawing under `anchor` (viewer pixels) in place. */
export function zoomAt(view: View, factor: number, anchor: { x: number; y: number }): View {
  const scale = clamp(view.scale * factor);
  const ratio = scale / view.scale;
  return {
    scale,
    x: anchor.x - (anchor.x - view.x) * ratio,
    y: anchor.y - (anchor.y - view.y) * ratio,
  };
}

export const panBy = (view: View, dx: number, dy: number): View => ({
  scale: view.scale,
  x: view.x + dx,
  y: view.y + dy,
});

/** Moves the view just enough to bring `box` (viewer pixels) inside the viewport. */
export function revealBox(
  view: View,
  box: { x: number; y: number; width: number; height: number },
  viewport: Extent,
  margin = 24,
): View {
  const shift = (start: number, size: number, available: number) => {
    if (start < margin) return margin - start;
    if (start + size > available - margin) return available - margin - (start + size);
    return 0;
  };
  return panBy(
    view,
    shift(box.x, box.width, viewport.width),
    shift(box.y, box.height, viewport.height),
  );
}
