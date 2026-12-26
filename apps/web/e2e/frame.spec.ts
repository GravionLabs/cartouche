// The frame around the editor, which jsdom cannot lay out: the activity bar, the sidebar and
// the status bar.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

test.use({ sidebar: true });

test('the splitter resizes the sidebar by pointer and keyboard, and a reload keeps it', async ({
  page,
}) => {
  const sidebar = page.locator('.hx-app-shell-sidebar');
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  const splitter = page.getByRole('separator', { name: 'Resize sidebar' });
  const width = async () => (await sidebar.boundingBox())!.width;

  await expect.poll(width).toBe(260);
  const box = (await splitter.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + 100);
  await page.mouse.up();
  await expect.poll(width).toBe(320);
  await splitter.press('ArrowLeft');
  await expect.poll(width).toBe(304);

  await page.reload();
  await expect(sidebar).toBeVisible();
  await expect.poll(width).toBe(304);
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(sidebar).toBeHidden();
});

test('the buttons of the status bar are targets of at least 24 by 24 px', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const buttons = page.locator('hx-status-zoom button');
  await expect(buttons).toHaveCount(3);
  const bar = (await page.locator('.hx-status-bar').boundingBox())!;

  for (const button of await buttons.all()) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(box.y).toBeGreaterThanOrEqual(bar.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
  }
});

test('a narrow window starts without the sidebar and lays it over the editor', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  const sidebar = page.locator('.hx-app-shell-sidebar');
  const content = page.locator('.hx-app-shell-content');
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  await expect(sidebar).toBeHidden();
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveCount(1);
  const before = (await content.boundingBox())!;

  await toggle.click();

  await expect(sidebar).toBeVisible();
  expect(await content.boundingBox()).toEqual(before);
  const box = (await sidebar.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  // It lies over the toolbar of the canvas too, and the bar above stays in reach.
  await sidebar.locator('[data-open-document]').click({ trial: true });
  await page.locator('hx-app-toolbar [data-file=new]').click({ trial: true });
  await sidebar.locator('[data-open-document]').click();
  await expect(sidebar).toBeHidden();
});

test('the command palette opens with its button and keys, and runs a command', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const button = page.getByRole('button', { name: 'Command palette' });
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  const top = (await toggle.boundingBox())!;
  const bottom = (await button.boundingBox())!;
  const bar = (await page.locator('.activity').boundingBox())!;
  // Below the views, at the bottom of the bar.
  expect(bottom.y).toBeGreaterThan(top.y + top.height);
  expect(bar.y + bar.height - (bottom.y + bottom.height)).toBeLessThan(10);

  const name = page.locator('cx-diagram-details input').first();
  await name.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(name).toBeFocused();

  await button.click();
  await expect(palette.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('keyboard short');
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(shortcuts).toBeVisible();
  // Not while a dialog is open.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('Escape');
  await expect(shortcuts).toBeHidden();
  await expect(palette).toBeHidden();
});
