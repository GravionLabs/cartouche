// Bundles the extension host into `dist/extension.js` (CommonJS, as VS Code loads it). `ng build`
// then writes the webview into `dist/webview`.
// Beside the bundle go the schema of the format and what a PNG is drawn with.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['vscode'],
  legalComments: 'none',
  sourcemap: true,
});

await mkdir('dist/schema', { recursive: true });
// `uml.schema.json` and the schemas of the kinds it refers to. The copies have no `$id`: the YAML
// extension would resolve the relative `$ref`s against that address and fetch the schemas from the
// site, instead of taking the files beside them.
const specs = '../../docs/specs';
for (const file of await readdir(specs)) {
  if (!file.endsWith('.schema.json')) continue;
  const schema = JSON.parse(await readFile(`${specs}/${file}`, 'utf8'));
  delete schema.$id;
  await writeFile(`dist/schema/${file}`, `${JSON.stringify(schema, null, 2)}\n`);
}
const wasm = createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm');
await cp(wasm, 'dist/resvg.wasm');
const inter = 'node_modules/@expo-google-fonts/inter';
await mkdir('dist/fonts', { recursive: true });
for (const font of [
  '400Regular',
  '400Regular_Italic',
  '600SemiBold',
  '700Bold',
  '700Bold_Italic',
]) {
  await cp(`${inter}/${font}/Inter_${font}.ttf`, `dist/fonts/Inter_${font}.ttf`);
}
await cp(`${inter}/LICENSE_FONT`, 'dist/fonts/LICENSE');
