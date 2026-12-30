import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createRasteriser, type ReadAsset } from './png';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><text>a</text></svg>';

/** The files as the build lays them beside the bundle, from the packages they are copied from. */
const require = createRequire(import.meta.url);
const inter = dirname(require.resolve('@expo-google-fonts/inter/package.json'));
const asset = (file: string) => {
  if (file === 'resvg.wasm') {
    return readFile(require.resolve('@resvg/resvg-wasm/index_bg.wasm'));
  }
  const name = file.replace(/^fonts\//, '');
  return readFile(join(inter, name.slice('Inter_'.length, -'.ttf'.length), name));
};

// One test: the WebAssembly is initialised once per process.
it('draws a PNG from the bytes that are read, and reads again after a failure', async () => {
  const read = vi.fn<ReadAsset>(async (file) => new Uint8Array(await asset(file)));
  read.mockRejectedValueOnce(new Error('not there'));
  const rasterise = createRasteriser(read);
  await expect(rasterise(SVG)).rejects.toThrow('not there');

  const { content } = await rasterise(SVG);

  // The signature of a PNG, then the width and height of its header: twice those of the SVG.
  expect([...content.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  const header = new DataView(content.buffer, content.byteOffset);
  expect([header.getUint32(16), header.getUint32(20)]).toEqual([40, 20]);
  expect(read.mock.calls.map(([file]) => file)).toEqual([
    'resvg.wasm',
    'resvg.wasm',
    'fonts/Inter_400Regular.ttf',
    'fonts/Inter_400Regular_Italic.ttf',
    'fonts/Inter_600SemiBold.ttf',
    'fonts/Inter_700Bold.ttf',
    'fonts/Inter_700Bold_Italic.ttf',
  ]);
});
