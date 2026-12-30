// How large the PNG of a drawing is. The command and the editor draw with different renderers and share this.
// The limit is that of Ariadne (https://github.com/GravionLabs/ariadne): packages/export/src/png-size.ts
// at commit 58d8016414153d1d95d87b334252690f5e75b6d6.

/** Pixels per unit of the SVG, so that text stays sharp on dense screens. */
export const PNG_SCALE = 2;

/** The longest side of a PNG, in pixels. Above it the renderers fail or leave the picture empty. */
export const PNG_MAX_SIDE = 16_384;

/** The smallest and largest scale that a PNG can be asked for. */
export const PNG_MIN_SCALE = 0.5;
export const PNG_MAX_SCALE = 8;

/**
 * The scale of the PNG of a drawing of this size: `wanted`, or less when the longest side would exceed
 * {@link PNG_MAX_SIDE}. The picture is reduced when the result is below `wanted`.
 */
export function pngScale(width: number, height: number, wanted: number = PNG_SCALE): number {
  return Math.min(wanted, PNG_MAX_SIDE / Math.max(width, height));
}
