/** A place on the canvas, in pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The point as it is written to a file: whole numbers (ADR 0002), and never `-0`. */
export function roundPoint(point: Point): Point {
  return { x: round(point.x), y: round(point.y) };
}

/** `Math.round(-0.4)` is `-0`, which YAML would write as `-0`. */
const round = (value: number): number => Math.round(value) + 0;
