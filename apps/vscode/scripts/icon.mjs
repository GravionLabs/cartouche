// Draws the icon of the extension, a PNG of 256 × 256 as VS Code wants it, from the icon of Cartouche.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Resvg, initWasm } from '@resvg/resvg-wasm';

const require = createRequire(import.meta.url);

export async function writeIcon(file) {
  await initWasm(await readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
  const svg = await readFile(new URL('../../../assets/icon/icon.svg', import.meta.url), 'utf8');
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 256 } }).render().asPng();
  await writeFile(file, png);
}
