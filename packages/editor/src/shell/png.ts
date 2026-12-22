import { InjectionToken } from '@angular/core';

/** Makes a PNG of an SVG, or fails. */
export type SvgToPng = (svg: string) => Promise<Uint8Array>;

/** A PNG has this many pixels per unit of the SVG. */
export const PNG_SCALE = 2;

/** In the browser: the SVG is drawn as an image onto a white canvas of twice its size. */
export async function svgToPng(svg: string): Promise<Uint8Array> {
  const image = new Image();
  // A data URL: it needs no release, and the canvas may still be read.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(image.naturalWidth * PNG_SCALE);
  canvas.height = Math.ceil(image.naturalHeight * PNG_SCALE);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser cannot draw the picture.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  // `null` when the canvas is larger than the browser can encode.
  if (!blob) throw new Error('The picture is too large for a PNG.');
  return new Uint8Array(await blob.arrayBuffer());
}

export const SVG_TO_PNG = new InjectionToken<SvgToPng>('SvgToPng', { factory: () => svgToPng });
