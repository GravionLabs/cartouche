// PNG from SVG without a browser. The renderer is WebAssembly and the fonts are those that come with the package,
// none of the system: the same SVG gives the same picture on every machine.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

/** Pixels per unit of the SVG, so that text stays sharp on dense screens. */
const SCALE = 2;

/** The weights and styles that the drawings use; `copy-assets.mjs` puts them next to the command. */
const FONTS = ['400Regular', '600SemiBold', '700Bold', '700Bold_Italic'];

let ready: Promise<void> | undefined;

export async function renderPng(svg: string): Promise<Uint8Array> {
  ready ??= initWasm(
    readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')),
  );
  await ready;
  const fontBuffers = FONTS.map((font) =>
    readFileSync(new URL(`./fonts/Inter_${font}.ttf`, import.meta.url)),
  );
  const resvg = new Resvg(svg, {
    font: { fontBuffers, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
    fitTo: { mode: 'zoom', value: SCALE },
  });
  return resvg.render().asPng();
}
