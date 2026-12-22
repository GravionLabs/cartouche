// `npm pack` takes only files of the package; the licenses are those of the repository.
import { copyFileSync } from 'node:fs';

for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) {
  copyFileSync(new URL(`../../${file}`, import.meta.url), new URL(file, import.meta.url));
}
