// What the build puts into the package beside the code. `npm pack` takes only files of the package.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const copy = (from, to) =>
  copyFileSync(new URL(from, import.meta.url), new URL(to, import.meta.url));

// The licenses are those of the repository.
for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) copy(`../../${file}`, file);

// The schemas of the formats, for editors.
for (const schema of [
  'activity-diagram.schema.json',
  'component-diagram.schema.json',
  'er-diagram.schema.json',
  'state-diagram.schema.json',
  'use-case-diagram.schema.json',
]) {
  copy(`../../docs/specs/${schema}`, `dist/${schema}`);
}

// The fonts of the PNG export, with their license (OFL-1.1).
const inter = 'node_modules/@expo-google-fonts/inter';
mkdirSync(new URL('dist/fonts/', import.meta.url), { recursive: true });
for (const font of ['400Regular', '600SemiBold', '700Bold', '700Bold_Italic']) {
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
