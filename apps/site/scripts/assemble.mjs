// Puts the pieces of the public site into one folder, the one that GitHub Pages serves:
//
//   /          the site (Astro Starlight, apps/site)
//   /app/      the web app (apps/web)
//
// Adapted from apps/site/scripts/assemble.mjs of GravionLabs/ariadne at 58d8016.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Where each piece is built, relative to the top folder of the repository. */
export const PIECES = {
  site: 'apps/site/dist',
  app: 'apps/web/dist/web/browser',
};

/**
 * Copies the built pieces from `repo` into `out` (which is emptied first).
 * Throws, naming the piece, when one is missing: a half-built site must not be published.
 */
export function assemble(repo, out) {
  const from = (piece) => resolve(repo, PIECES[piece]);
  for (const piece of Object.keys(PIECES)) {
    if (!existsSync(join(from(piece), 'index.html'))) {
      throw new Error(`The ${piece} is not built: ${PIECES[piece]}/index.html is missing.`);
    }
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(from('site'), out, { recursive: true });
  cpSync(from('app'), join(out, 'app'), { recursive: true });
  return out;
}
