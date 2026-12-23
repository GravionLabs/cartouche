// What both tests need: the built app on a port of its own, without the File System Access API, so
// that files are opened by upload and saved by download, and a failure for every error of the page.

import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';

export { expect };

const ROOT = join(import.meta.dirname, '../dist/web/browser');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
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
  page: async ({ page, appUrl }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(() => {
      for (const name of ['showOpenFilePicker', 'showSaveFilePicker']) {
        Object.defineProperty(window, name, { value: undefined });
      }
    });
    await page.goto(appUrl);
    await use(page);
    expect(errors, 'errors of the page').toEqual([]);
  },
});

/** Makes an empty document in the dialog of New; `label` is that of the kind, "class diagram". */
export async function newDiagram(page: Page, label: string): Promise<void> {
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('radio', { name: label }).check();
  await page.getByRole('button', { name: `Empty ${label}` }).click();
}

/** The same without the mouse. */
export async function newDiagramByKeys(page: Page, label: string): Promise<void> {
  await page.locator('[data-file="new"]').first().press('Enter');
  const radios = page.locator('cx-new-dialog').getByRole('radio');
  const wanted = page.getByRole('radio', { name: label });
  await expect(radios.first()).toBeFocused();
  for (let left = await radios.count(); left > 0 && !(await wanted.isChecked()); left--) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(wanted).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: `Empty ${label}` })).toBeFocused();
  await page.keyboard.press('Enter');
}

/** Opens a file through the upload fallback. */
export async function openFile(page: Page, name: string, content: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-file="open"]').first().click();
  await (await chooser).setFiles({ name, mimeType: 'text/yaml', buffer: Buffer.from(content) });
}
