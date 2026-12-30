// What both tests need: the built app on a port of its own, without the File System Access API, so
// that files are opened by upload and saved by download (a spec can keep the pickers), and a failure
// for every error of the page.

import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';

export { expect };

/** What the activity bar and its gap take of the width of the window; a spec about a canvas adds it. */
export const ACTIVITY_BAR = 52;

const ROOT = join(import.meta.dirname, '../dist/web/browser');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

/** The files of the build; every other path is the app, as on a real server. */
export async function serve(): Promise<Server> {
  const index = await readFile(join(ROOT, 'index.html')).catch(() => {
    throw new Error(`The web app is not built (${ROOT}). Run "pnpm build" first.`);
  });
  const server = createServer((request, response) => {
    const path = normalize(new URL(request.url ?? '/', 'http://localhost').pathname);
    void readFile(join(ROOT, path)).then(
      (content) => {
        const type = TYPES[extname(path)] ?? 'application/octet-stream';
        response.writeHead(200, { 'content-type': type }).end(content);
      },
      () => response.writeHead(200, { 'content-type': TYPES['.html'] }).end(index),
    );
  });
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  return server;
}

interface Options {
  /**
   * Start as the app does, with the sidebar docked. The other specs are about the editor and start
   * with the sidebar closed, so that its canvas has the room of the window.
   */
  sidebar: boolean;
  /**
   * Keep the file pickers of the browser, so that the app saves in place. Their dialogs cannot be
   * answered by a test; a spec replaces them with its own.
   */
  pickers: boolean;
}

export const test = base.extend<Options, { appUrl: string }>({
  sidebar: [false, { option: true }],
  pickers: [false, { option: true }],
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
  page: async ({ page, appUrl, sidebar, pickers }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    if (!pickers) {
      await page.addInitScript(() => {
        for (const name of ['showOpenFilePicker', 'showSaveFilePicker']) {
          Object.defineProperty(window, name, { value: undefined });
        }
      });
    }
    if (!sidebar) {
      // Only at the first start, so that a reload keeps what the test chose.
      await page.addInitScript(() => {
        if (localStorage.getItem('cartouche.sidebar-open') === null) {
          localStorage.setItem('cartouche.sidebar-open', '0');
        }
      });
    }
    await page.goto(appUrl);
    await use(page);
    expect(errors, 'errors of the page').toEqual([]);
  },
});

/** A new, empty diagram with the mouse: New, its kind, Empty. */
export async function newDiagram(page: Page, kind: string): Promise<void> {
  await page.locator('[data-file="new"]').first().click();
  await page.locator('cx-new-dialog').getByRole('tab', { name: kind }).click();
  await page.getByRole('button', { name: `Empty ${kind.toLowerCase()}` }).click();
}

/** The same with the keyboard: Enter on New, the arrow keys to the kind, Enter. */
export async function newDiagramByKeyboard(page: Page, kind: string): Promise<void> {
  await page.locator('[data-file="new"]').first().press('Enter');
  const kinds = page.locator('cx-new-dialog').getByRole('tab');
  await expect(kinds.first()).toBeFocused();
  const names = (await kinds.allTextContents()).map((name) => name.trim());
  expect(names).toContain(kind);
  for (let at = 0; at < names.indexOf(kind); at++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
}

/** Opens a file through the upload fallback. */
export async function openFile(page: Page, name: string, content: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-file="open"]').first().click();
  await (await chooser).setFiles({ name, mimeType: 'text/yaml', buffer: Buffer.from(content) });
}
