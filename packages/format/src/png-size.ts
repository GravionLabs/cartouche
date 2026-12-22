// How large the PNG of a drawing is. The command and the editor draw with different renderers and share this.
// The limit is that of Ariadne (https://github.com/GravionLabs/ariadne): packages/export/src/png-size.ts
// at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** Pixels per unit of the SVG, so that text stays sharp on dense screens. */
export const PNG_SCALE = 2;

/** The longest side of a PNG, in pixels. Above it the renderers fail or leave the picture empty. */
export const PNG_MAX_SIDE = 16_384;

/**
 * The scale of the PNG of a drawing of this size: {@link PNG_SCALE}, or less when the longest side
 * would exceed {@link PNG_MAX_SIDE}. The picture is reduced when the result is below `PNG_SCALE`.
 */
export function pngScale(width: number, height: number): number {
  return Math.min(PNG_SCALE, PNG_MAX_SIDE / Math.max(width, height));
}
