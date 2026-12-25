// PNG from SVG without a browser. The renderer is WebAssembly and the fonts are those that come with the package,
// none of the system: the same SVG gives the same picture on every machine.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PNG_SCALE, pngScale } from '@gravionlabs/cartouche-format';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { RenderError } from './render-error';

/** The weights and styles that the drawings use; `copy-assets.mjs` puts them next to the command. */
const FONTS = ['400Regular', '400Regular_Italic', '600SemiBold', '700Bold', '700Bold_Italic'];

let ready: Promise<void> | undefined;

export interface Png {
  readonly content: Uint8Array;
  /** The pixels per unit of the SVG, when the picture had to be reduced. */
  readonly reducedTo?: number;
}

/** @throws RenderError when the picture cannot be drawn. */
export async function renderPng(svg: string): Promise<Png> {
  try {
    ready ??= initWasm(
      readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
    );
    await ready;
    // The size is that of the SVG as the renderer reads it; it needs no fonts.
    const { width, height } = new Resvg(svg);
    const scale = pngScale(width, height);
    const fontBuffers = FONTS.map((font) =>
      readFileSync(new URL(`./fonts/Inter_${font}.ttf`, import.meta.url)),
    );
    const resvg = new Resvg(svg, {
      font: { fontBuffers, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
      fitTo: { mode: 'zoom', value: scale },
    });
    const content = resvg.render().asPng();
    return scale < PNG_SCALE ? { content, reducedTo: scale } : { content };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RenderError(`The PNG could not be drawn: ${reason}`);
  }
}
