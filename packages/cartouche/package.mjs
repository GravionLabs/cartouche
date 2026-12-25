// Builds the package and packs it for a release: `npm/gravionlabs-cartouche-<version>.tgz`, and the same
// file as `npm/cartouche.tgz`, a name that a link to the latest release can use.
//
//   pnpm --filter @gravionlabs/cartouche package <version> [--no-build] [--out <folder>]
//
// The version is written into the packed copy only; package.json is not changed.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('.', import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'no-build': { type: 'boolean' }, out: { type: 'string' } },
});
const [version = ''] = positionals;
if (positionals.length !== 1 || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`One version such as 1.2.3 is needed, not "${positionals.join(' ')}".`);
  process.exit(2);
}

const shell = process.platform === 'win32';
if (!values['no-build']) {
  execFileSync('pnpm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell });
}

const out = resolve(values.out ?? join(root, 'npm'));
mkdirSync(out, { recursive: true });
const staging = mkdtempSync(join(tmpdir(), 'cartouche-package-'));
try {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  // The scripts and the packages of the workspace mean nothing outside of it.
  delete manifest.scripts;
  delete manifest.devDependencies;
  writeFileSync(
    join(staging, 'package.json'),
    `${JSON.stringify({ ...manifest, version }, undefined, 2)}\n`,
  );
  for (const name of [...manifest.files, 'README.md']) {
    cpSync(join(root, name), join(staging, name), { recursive: true });
  }
  execFileSync('npm', ['pack', '--loglevel=error', '--pack-destination', out], {
    cwd: staging,
    stdio: ['ignore', 'ignore', 'inherit'],
    shell,
  });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
const packed = join(out, `gravionlabs-cartouche-${version}.tgz`);
copyFileSync(packed, join(out, 'cartouche.tgz'));
console.log(packed);
