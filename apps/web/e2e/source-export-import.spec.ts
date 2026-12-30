// Typing into the source panel, the downloads of the export menu and opening files of other tools.

import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const ORDERS = `kind: class-diagram
version: 1
name: Orders
classes:
  - id: order
    name: Order
  - id: clock
    name: Clock
relations:
  - id: reads
    kind: dependency
    from: order
    to: clock
`;

const MERMAID = `classDiagram
  class Order
  class Line
  Order *-- Line
  style Order fill:#f00
  click Line href "https://example.com"
`;

const STATE_MERMAID = `stateDiagram-v2
  [*] --> Still
  Still --> Moving : push
  Moving --> [*]
  style Still fill:#f00
`;

const COMPOSE = `services:
  web:
    image: nginx:1.27
    ports:
      - '80:80'
    restart: always
    depends_on:
      - db
  db:
    image: postgres:17
`;

const names = (page: Page) => page.locator('cx-class-canvas .name');

test('typing in the source panel changes the canvas, unless the text is invalid', async ({
  page,
}) => {
  await openFile(page, 'orders.uml.yaml', ORDERS);
  await expect(names(page)).toHaveText(['Order', 'Clock']);
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  const panel = page.locator('cx-source-panel');
  const status = panel.locator('.status');
  const line = panel.locator('.cm-line', { hasText: /name: Clock/ });

  await line.click();
  await page.keyboard.press('End');
  await page.keyboard.type('Tower');
  await expect(names(page)).toHaveText(['Order', 'ClockTower']);
  await expect(status).toHaveAttribute('data-kind', 'synced');

  // A second colon in the line is not YAML.
  await page.keyboard.type(': Big');
  await expect(status).toHaveAttribute('data-kind', 'error');
  await expect(status.getByRole('button', { name: /^Line \d+:\d+$/ })).toBeVisible();
  await expect(status.locator('.message')).not.toBeEmpty();
  await expect(status).toContainText('The diagram keeps its last valid state.');
  await expect(names(page)).toHaveText(['Order', 'ClockTower']);
});

/** Saves one file of the export menu, which closes with that. */
async function download(page: Page, file: string): Promise<{ name: string; content: Buffer }> {
  await page.locator('[data-action="export"]').click();
  const started = page.waitForEvent('download');
  await page.getByRole('button', { name: `Download ${file}`, exact: true }).click();
  const made = await started;
  return { name: made.suggestedFilename(), content: await readFile(await made.path()) };
}

test('export downloads SVG, PNG, Mermaid and Markdown', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', ORDERS);
  await expect(names(page)).toHaveText(['Order', 'Clock']);

  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const [file, start] of [
    ['orders.svg', Buffer.from('<svg ')],
    ['orders.png', PNG],
    ['orders.mmd', Buffer.from('classDiagram\n')],
    ['orders.md', Buffer.from('# Orders\n')],
  ] as const) {
    const made = await download(page, file);
    expect(made.name).toBe(file);
    expect(made.content.subarray(0, start.length), file).toEqual(start);
  }
});

test('a Mermaid file opens as a new, unsaved diagram and says what was left out', async ({
  page,
}) => {
  await openFile(page, 'shop.mmd', MERMAID);

  await expect(names(page)).toHaveText(['Order', 'Line']);
  await expect(page.locator('app-notice-toasts .hx-toast-detail')).toHaveText(
    'Styles are left out. Links are left out.',
  );
  const tab = page.locator('cx-document-tabs [role=tab]');
  await expect(tab).toHaveText(/shop/);
  await expect(tab.locator('.hx-tab-bar-modified')).toBeVisible();

  // It has no file yet: saving makes one with the ending of the kind, not the Mermaid file.
  const started = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+s');
  expect((await started).suggestedFilename()).toBe('shop.uml.yaml');
  await expect(tab.locator('.hx-tab-bar-modified')).toHaveCount(0);
});

test('a Mermaid state diagram opens as a new, unsaved diagram with its notice', async ({
  page,
}) => {
  await openFile(page, 'motion.mmd', STATE_MERMAID);

  await expect(page.locator('cx-state-canvas .name')).toHaveText(['Still', 'Moving']);
  await expect(page.locator('app-notice-toasts .hx-toast-detail')).toHaveText(
    'Styles are left out.',
  );
  const tab = page.locator('cx-document-tabs [role=tab]');
  await expect(tab).toHaveText(/motion/);
  await expect(tab.locator('.hx-tab-bar-modified')).toBeVisible();
});

test('a Compose file opens as a new, unsaved deployment diagram with its notice', async ({
  page,
}) => {
  await openFile(page, 'compose.yaml', COMPOSE);

  const canvas = page.locator('cx-deployment-canvas');
  for (const name of ['web', 'db', 'nginx:1.27', 'postgres:17']) {
    await expect(canvas.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(page.locator('app-notice-toasts .hx-toast-detail')).toHaveText(
    'Other settings of services, such as environment and restart, are left out.',
  );
  const tab = page.locator('cx-document-tabs [role=tab]');
  await expect(tab).toHaveText(/compose/);
  await expect(tab.locator('.hx-tab-bar-modified')).toBeVisible();
});
