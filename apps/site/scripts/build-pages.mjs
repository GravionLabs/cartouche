// The one command for the public site (`pnpm run pages`): builds the site and the web app under the
// same base path and joins them into `dist/pages`. SITE_BASE replaces `/cartouche/`.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble, PIECES } from './assemble.mjs';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const base = `/${process.env['SITE_BASE'] ?? '/cartouche/'}/`.replace(/\/{2,}/g, '/');

const build = (name, ...args) =>
  execFileSync('pnpm', ['--filter', name, 'run', 'build', ...args], {
    cwd: repo,
    stdio: 'inherit',
    env: { ...process.env, SITE_BASE: base },
  });

// What an earlier run left must not stand in for a part that this one does not build.
for (const piece of Object.values(PIECES)) {
  rmSync(resolve(repo, piece), { recursive: true, force: true });
}
// The site checks its examples with the command `cartouche`.
build('@gravionlabs/cartouche');
build('@gravionlabs/cartouche-site');
// `demo` adds the notice that diagrams stay in this browser; `production` has to be named with it.
build(
  '@gravionlabs/cartouche-web',
  '--configuration',
  'production,demo',
  '--base-href',
  `${base}app/`,
);
console.log(`Assembled the site in ${assemble(repo, resolve(repo, 'dist/pages'))}`);
