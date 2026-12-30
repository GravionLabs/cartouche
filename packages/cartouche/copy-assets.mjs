// What the build puts into the package beside the code. `npm pack` takes only files of the package.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const copy = (from, to) =>
  copyFileSync(new URL(from, import.meta.url), new URL(to, import.meta.url));

// The licenses are those of the repository.
for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) copy(`../../${file}`, file);

// The schemas of the formats, for editors. `exports` in package.json names each one.
for (const file of readdirSync(new URL('../../docs/specs/', import.meta.url))) {
  if (file.endsWith('.schema.json')) copy(`../../docs/specs/${file}`, `dist/${file}`);
}

// The stylesheet of the diagrams on a Markdown page.
copy('../markdown/src/diagram.css', 'dist/markdown.css');

// The grammar of `import`, with its license (MIT). The package of the grammar is no dependency: its install
// script would build native code.
const grammar = 'node_modules/tree-sitter-c-sharp';
copy(`${grammar}/tree-sitter-c_sharp.wasm`, 'dist/tree-sitter-c_sharp.wasm');
copy(`${grammar}/LICENSE`, 'dist/tree-sitter-c-sharp.LICENSE');

// The fonts of the PNG export, with their license (OFL-1.1).
const inter = 'node_modules/@expo-google-fonts/inter';
mkdirSync(new URL('dist/fonts/', import.meta.url), { recursive: true });
for (const font of [
  '400Regular',
  '400Regular_Italic',
  '600SemiBold',
  '700Bold',
  '700Bold_Italic',
]) {
  copy(`${inter}/${font}/Inter_${font}.ttf`, `dist/fonts/Inter_${font}.ttf`);
}
copy(`${inter}/LICENSE_FONT`, 'dist/fonts/LICENSE');

// The Angular wrapper names the element by its package in the workspace; here it is an entry of this package.
for (const file of ['index.js', 'index.d.ts']) {
  const url = new URL(`dist/viewer/angular/${file}`, import.meta.url);
  const text = readFileSync(url, 'utf8');
  writeFileSync(
    url,
    text.replaceAll('@gravionlabs/cartouche-viewer', '@gravionlabs/cartouche/viewer'),
  );
}
