// The icons live in assets/icon. Angular takes assets only from below the app, so they are copied into public/.
import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

for (const name of ['icon.svg', 'icon-16.svg']) {
  cpSync(
    fileURLToPath(new URL(`../../assets/icon/${name}`, import.meta.url)),
    fileURLToPath(new URL(`public/${name}`, import.meta.url)),
  );
}
