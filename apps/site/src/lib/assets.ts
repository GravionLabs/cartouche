// The files the site serves by their address and that Astro does not bundle: the logo, the images of
// the pages, the picture of a shared link (the social preview of the repository), the schemas of the
// formats below `schemas/` (the address is their `$id`), and the pictures of the examples and the
// samples, which are drawn here. The copies of those pictures in `docs/images/examples` are what
// GitHub shows; a test keeps them equal to the drawn ones.
// Adapted from apps/site/src/lib/assets.ts of GravionLabs/ariadne at 58d8016.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { drawPictures, drawSamples } from './pictures';

/** `[address on the site, path in the repository]`. */
const SITE_ASSETS: readonly (readonly [string, string])[] = [
  ['logo.svg', 'assets/icon/icon.svg'],
  ['images', 'docs/images'],
  ['social-preview.png', '.github/social-preview.png'],
];

/** {@link SITE_ASSETS} and every schema of `docs/specs`. */
function siteFiles(repoRoot: string): readonly (readonly [string, string])[] {
  const schemas = readdirSync(resolve(repoRoot, 'docs/specs'))
    .filter((file) => file.endsWith('.schema.json'))
    .map((file) => [`schemas/${file}`, `docs/specs/${file}`] as const);
  return [...SITE_ASSETS, ...schemas];
}

const TYPES: Readonly<Record<string, string>> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

/** What the dev server answers to the address `url`, or null when it is no asset. */
export function assetOf(repoRoot: string, url: string): string | Buffer | null {
  const path = decodeURIComponent(url.split('?')[0] ?? '');
  for (const [name, svg] of [...drawPictures(repoRoot), ...drawSamples(repoRoot)]) {
    if (path.endsWith(`/images/${name}`)) return svg;
  }
  for (const [address, source] of siteFiles(repoRoot)) {
    const at = path.indexOf(`/${address}`);
    if (at < 0) continue;
    const root = resolve(repoRoot, source);
    const file = resolve(root, path.slice(at + address.length + 2));
    const inside = file === root || file.startsWith(`${root}${sep}`);
    if (inside && existsSync(file) && statSync(file).isFile()) return readFileSync(file);
  }
  return null;
}

/** Copies the assets into the built site (`outDir`) and draws the pictures into it. */
export function writeAssets(repoRoot: string, outDir: string): void {
  for (const [address, source] of siteFiles(repoRoot)) {
    const target = join(outDir, address);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(resolve(repoRoot, source), target, { recursive: true });
  }
  for (const [name, svg] of [...drawPictures(repoRoot), ...drawSamples(repoRoot)]) {
    const target = join(outDir, 'images', name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, svg);
  }
}

/** Serves the assets in the dev server and writes them into the built site. */
export function siteAssets(repoRoot: string): AstroIntegration {
  return {
    name: 'cartouche-assets',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((request, response, next) => {
          const url = request.url ?? '';
          const asset = assetOf(repoRoot, url);
          if (asset === null) return next();
          const type = TYPES[extname(url.split('?')[0] ?? '')] ?? 'application/octet-stream';
          response.setHeader('Content-Type', type);
          response.setHeader('Cache-Control', 'no-cache');
          response.end(asset);
        });
      },
      'astro:build:done': ({ dir }) => writeAssets(repoRoot, fileURLToPath(dir)),
    },
  };
}
