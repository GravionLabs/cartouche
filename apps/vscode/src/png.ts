// PNG from SVG without a browser, as `cartouche export` draws it (packages/cartouche/src/png.ts,
// which the extension may not import, ADR 0001). The renderer is WebAssembly and the fonts are those
// the build copies beside the bundle, so one extension runs on every platform.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG_SCALE, pngScale } from '@gravionlabs/cartouche-format';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import type { Rasterise } from './export-formats';

const FONTS = ['400Regular', '400Regular_Italic', '600SemiBold', '700Bold', '700Bold_Italic'];

/** The WebAssembly can be initialised once per process. */
let ready: Promise<void> | undefined;

/** The rasteriser with the files in `folder`, which it loads on first use. */
export function createRasteriser(folder: string): Rasterise {
  return async (svg) => {
    ready ??= initWasm(await readFile(join(folder, 'resvg.wasm')));
    await ready;
    // The size is that of the SVG as the renderer reads it; it needs no fonts.
    const { width, height } = new Resvg(svg);
    const scale = pngScale(width, height);
    const fontBuffers = await Promise.all(
      FONTS.map((font) => readFile(join(folder, 'fonts', `Inter_${font}.ttf`))),
    );
    const resvg = new Resvg(svg, {
      font: { fontBuffers, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
      fitTo: { mode: 'zoom', value: scale },
    });
    const content = resvg.render().asPng();
    return scale < PNG_SCALE ? { content, reducedTo: scale } : { content };
  };
}
