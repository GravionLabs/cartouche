import { InjectionToken } from '@angular/core';
import { PNG_MAX_SIDE, PNG_SCALE, pngScale } from '@gravionlabs/cartouche-format/png-size';

export interface Png {
  readonly content: Uint8Array;
  /** The pixels per unit of the SVG, when the picture had to be reduced. */
  readonly reducedTo?: number;
}

export interface PngOptions {
  /** The pixels per unit of the SVG, `PNG_SCALE` when not set. */
  readonly scale?: number;
  /** White is painted under the drawing, so that no edge of a light picture is see-through. */
  readonly onWhite?: boolean;
}

/** Makes a PNG of an SVG, or fails. */
export type SvgToPng = (svg: string, options?: PngOptions) => Promise<Png>;

/** In the browser: the SVG is drawn as an image onto a canvas, its size by `pngScale`. */
export async function svgToPng(
  svg: string,
  { scale: wanted = PNG_SCALE, onWhite = true }: PngOptions = {},
): Promise<Png> {
  const image = new Image();
  // A data URL: it needs no release, and the canvas may still be read.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = pngScale(image.naturalWidth, image.naturalHeight, wanted);
  // The minimum: a rounding error must not add a pixel above the limit.
  const side = (length: number) => Math.min(PNG_MAX_SIDE, Math.ceil(length * scale));
  canvas.width = side(image.naturalWidth);
  canvas.height = side(image.naturalHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser cannot draw the picture.');
  if (onWhite) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  // `null` when the canvas is larger than the browser can encode.
  if (!blob) throw new Error('The picture is too large for a PNG.');
  const content = new Uint8Array(await blob.arrayBuffer());
  return scale < wanted ? { content, reducedTo: scale } : { content };
}

export const SVG_TO_PNG = new InjectionToken<SvgToPng>('SvgToPng', { factory: () => svgToPng });
