// PNG from SVG without a browser. The renderer is WebAssembly and the fonts are those that come with the package,
// none of the system: the same SVG gives the same picture on every machine.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PNG_SCALE, pngScale } from '@gravionlabs/cartouche-format';
import { initWasm, Resvg, type ResvgRenderOptions } from '@resvg/resvg-wasm';
import { RenderError } from './render-error';

/** The weights and styles that the drawings use; `copy-assets.mjs` puts them next to the command. */
const FONTS = ['400Regular', '400Regular_Italic', '600SemiBold', '700Bold', '700Bold_Italic'];

let ready: Promise<void> | undefined;

/** A picture that had to be drawn smaller than asked for. */
export interface Reduction {
  /** The pixels per unit of the SVG that the picture has. */
  readonly to: number;
  /** The pixels per unit of the SVG that was asked for. */
  readonly asked: number;
}

export interface Png {
  readonly content: Uint8Array;
  readonly reduced?: Reduction;
}

/** The size of the SVG as the renderer reads it. The WebAssembly memory is freed right after. */
function measure(svg: string): { width: number; height: number } {
  const resvg = new Resvg(svg);
  try {
    return { width: resvg.width, height: resvg.height };
  } finally {
    resvg.free();
  }
}

/** The PNG of the SVG. The renderer and the picture are freed, also when drawing throws. */
function draw(svg: string, options: ResvgRenderOptions): Uint8Array {
  const resvg = new Resvg(svg, options);
  try {
    const image = resvg.render();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}

/**
 * @param scale the pixels per unit of the SVG, `PNG_SCALE` when not given.
 * @throws RenderError when the picture cannot be drawn.
 */
export async function renderPng(svg: string, scale: number = PNG_SCALE): Promise<Png> {
  try {
    ready ??= initWasm(
      readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
    );
    await ready;
    // The size is that of the SVG as the renderer reads it; it needs no fonts.
    const { width, height } = measure(svg);
    const fitted = pngScale(width, height, scale);
    const fontBuffers = FONTS.map((font) =>
      readFileSync(new URL(`./fonts/Inter_${font}.ttf`, import.meta.url)),
    );
    const content = draw(svg, {
      font: { fontBuffers, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
      fitTo: { mode: 'zoom', value: fitted },
    });
    return fitted < scale ? { content, reduced: { to: fitted, asked: scale } } : { content };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new RenderError(`The PNG could not be drawn: ${reason}`);
  }
}
