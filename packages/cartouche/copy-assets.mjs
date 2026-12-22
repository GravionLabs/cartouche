// What the build puts into the package beside the code. `npm pack` takes only files of the package.
import { copyFileSync, mkdirSync } from 'node:fs';

const copy = (from, to) =>
  copyFileSync(new URL(from, import.meta.url), new URL(to, import.meta.url));

// The licenses are those of the repository.
for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) copy(`../../${file}`, file);

// The fonts of the PNG export, with their license (OFL-1.1).
const inter = 'node_modules/@expo-google-fonts/inter';
mkdirSync(new URL('dist/fonts/', import.meta.url), { recursive: true });
for (const font of ['400Regular', '600SemiBold', '700Bold', '700Bold_Italic']) {
  copy(`${inter}/${font}/Inter_${font}.ttf`, `dist/fonts/Inter_${font}.ttf`);
}
copy(`${inter}/LICENSE_FONT`, 'dist/fonts/LICENSE');
