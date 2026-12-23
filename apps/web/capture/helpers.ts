// What the captures share: a page that looks the same on every run, and the writing of the pictures.
// Adapted from apps/web/capture/helpers.ts of GravionLabs/ariadne at 58d8016.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as base, expect, type Browser, type Page } from '@playwright/test';
import sharp from 'sharp';
import { openFile, serve } from '../e2e/fixtures';

export { expect };

/** Where the pictures of the guide are written. */
const IMAGES = join(import.meta.dirname, '../../../docs/images/guide');

/** A picture over this is too big for a repository that keeps every version of it. */
const MAX_PNG_BYTES = 400_000;
const MAX_GIF_BYTES = 2_000_000;

/** The same font on every machine: the files of the DejaVu package, not what is installed. */
const FONTS = join(
  dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')),
  'ttf',
);
const FONT_ADDRESS = '/__capture-fonts/';

const face = (family: string, file: string, weight: string) =>
  `@font-face { font-family: '${family}'; font-weight: ${weight};` +
  ` src: url('${FONT_ADDRESS}${file}'); }`;

const STYLE = `
  ${face('Capture Sans', 'DejaVuSans.ttf', '100 500')}
  ${face('Capture Sans', 'DejaVuSans-Bold.ttf', '600 900')}
  ${face('Capture Mono', 'DejaVuSansMono.ttf', '100 900')}
  *, *::before, *::after {
    font-family: 'Capture Sans' !important;
    caret-color: transparent !important;
    animation: none !important;
    transition: none !important;
    scroll-behavior: auto !important;
  }
  .cm-editor, .cm-editor * { font-family: 'Capture Mono' !important; }
`;

/**
 * Makes a page capturable: a clean storage on every load (no draft, no remembered panel), no native
 * file pickers (a script cannot reach them), one font, no caret and no animation.
 */
async function prepare(page: Page): Promise<void> {
  await page.route(`**${FONT_ADDRESS}*`, (route) =>
    route.fulfill({
      path: join(FONTS, new URL(route.request().url()).pathname.slice(FONT_ADDRESS.length)),
      contentType: 'font/ttf',
    }),
  );
  await page.addInitScript((css) => {
    localStorage.clear();
    for (const name of ['showOpenFilePicker', 'showSaveFilePicker']) {
      Object.defineProperty(window, name, { value: undefined, configurable: true });
    }
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    });
  }, STYLE);
}

export const test = base.extend<object, { appUrl: string }>({
  appUrl: [
    // Playwright reads the fixtures a fixture needs from the pattern, so there has to be one.
    // oxlint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const server = await serve();
      await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      server.closeAllConnections();
      server.close();
    },
    { scope: 'worker' },
  ],
  page: async ({ page }, use) => {
    // A picture of a broken app is not a picture for the guide.
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await prepare(page);
    await use(page);
    expect(errors, 'errors of the page').toEqual([]);
  },
});

/**
 * Waits for the page to be still: fonts loaded, and what is on the canvas at the same place for
 * several frames in a row (the layout and the fitting of the view come after a change).
 */
export async function settle(page: Page): Promise<void> {
  const still = await page.evaluate(async () => {
    await document.fonts.ready;
    const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
    const state = () =>
      [...document.querySelectorAll('.f-node, .f-group, .f-connection, f-canvas, dialog')]
        .map((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return [x, y, width, height].map((value) => value.toFixed(1)).join();
        })
        .join('|');
    let last = '';
    let same = 0;
    for (let i = 0; i < 600 && same < 20; i++) {
      await frame();
      const now = state();
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return same >= 20;
  });
  if (!still) throw new Error('The page does not come to rest.');
}

/** Opens the editor without a document. */
export async function openApp(page: Page, appUrl: string): Promise<void> {
  await page.goto(appUrl);
  await page.locator('cx-shell').waitFor();
  // Before any diagram is opened: its layout measures the text.
  await page.evaluate(() =>
    Promise.all(
      ['400 16px "Capture Sans"', '700 16px "Capture Sans"', '16px "Capture Mono"'].map((font) =>
        document.fonts.load(font),
      ),
    ),
  );
  await settle(page);
}

/** Opens a diagram through the upload fallback and waits until it is drawn. */
export async function openDiagram(page: Page, name: string, content: string): Promise<void> {
  await openFile(page, name, content);
  await page.locator('.f-node').first().waitFor();
  await unhover(page);
  await settle(page);
}

/** Moves the pointer off everything, so that nothing is drawn as hovered. */
export async function unhover(page: Page): Promise<void> {
  await page.mouse.move(2, page.viewportSize()!.height - 2);
}

/**
 * Writes `docs/images/guide/<name>-light.png` and `-dark.png` of what is shown. The app follows the
 * color scheme of the system, so an open menu or dialog stays open. With `lossless`, every color is
 * kept: the palette shows as bands in the large plain areas of a picture with many pixels.
 */
export async function shots(
  page: Page,
  name: string,
  { lossless = false }: { lossless?: boolean } = {},
): Promise<void> {
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator('html')).toHaveClass(
      theme === 'dark' ? /app-dark/ : /^(?!.*app-dark)/,
    );
    await settle(page);
    const raw = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    // A palette image: an interface has few colors, and the file is much smaller.
    const png = await sharp(raw)
      .png(lossless ? { compressionLevel: 9 } : { palette: true, quality: 90, compressionLevel: 9 })
      .toBuffer();
    if (png.length > MAX_PNG_BYTES) {
      throw new Error(`${name}-${theme}.png is ${png.length} bytes, over ${MAX_PNG_BYTES}.`);
    }
    mkdirSync(IMAGES, { recursive: true });
    writeFileSync(join(IMAGES, `${name}-${theme}.png`), png);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

export function hasFfmpeg(): boolean {
  return spawnSync('ffmpeg', ['-version']).status === 0;
}

/** Takes a picture of the page and holds it for `holdMs`. */
export type Frame = (holdMs?: number) => Promise<void>;

/**
 * Makes `docs/images/guide/<name>.gif`, 960 px wide, from the pictures that `steps` asks for.
 * Pictures, not a video: codec noise would make the GIF bigger and different on every run.
 */
export async function gif(
  browser: Browser,
  name: string,
  steps: (page: Page, frame: Frame) => Promise<void>,
): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'cartouche-gif-'));
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await prepare(page);
    const frames: { file: string; holdMs: number }[] = [];
    await steps(page, async (holdMs = 700) => {
      const file = `frame-${String(frames.length).padStart(3, '0')}.png`;
      await page.screenshot({ path: join(work, file), animations: 'disabled', caret: 'hide' });
      frames.push({ file, holdMs });
    });

    // The concat demuxer: a file and a duration for each frame, the last file once more.
    const list = frames
      .map(({ file, holdMs }) => `file '${file}'\nduration ${holdMs / 1000}`)
      .concat(`file '${frames.at(-1)!.file}'`)
      .join('\n');
    writeFileSync(join(work, 'frames.txt'), list);

    mkdirSync(IMAGES, { recursive: true });
    const out = join(IMAGES, `${name}.gif`);
    const filter =
      'scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];' +
      '[b][p]paletteuse=dither=bayer:bayer_scale=3';
    const input = ['-f', 'concat', '-safe', '0', '-i', join(work, 'frames.txt')];
    const run = spawnSync(
      'ffmpeg',
      ['-y', '-v', 'error', ...input, '-vf', filter, '-loop', '0', out],
      { encoding: 'utf8' },
    );
    if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`);
    const { size } = statSync(out);
    if (size > MAX_GIF_BYTES) {
      rmSync(out);
      throw new Error(`${name}.gif is ${size} bytes, over ${MAX_GIF_BYTES}: fewer frames.`);
    }
  } finally {
    await context.close();
    rmSync(work, { recursive: true, force: true });
  }
}
