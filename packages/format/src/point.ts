// Copied and adapted from Ariadne (https://github.com/GravionLabs/ariadne):
// packages/core/src/diagram.ts and packages/core/src/layout.ts
// at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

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

/** The extent of something on the canvas, in pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A place with an extent; the point is the top-left corner. */
export interface Rect extends Point, Size {}
