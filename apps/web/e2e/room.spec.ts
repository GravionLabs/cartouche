// What only a browser shows: where the focus is after a modal dialog, and the room of the canvas.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

test('the focus returns to New when its dialog is closed', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const opener = page.locator('hx-app-toolbar [data-file=new]');

  await opener.click();
  await expect(page.locator('cx-new-dialog dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('a width of a larger window leaves the canvas 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.evaluate(() => localStorage.setItem('cartouche.source-width', '2000'));
  await page.reload();
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  // The inspector takes its room only while something is selected.
  await page.locator('cx-class-canvas .class-card').first().click();
  await expect(page.locator('cx-inspector-frame')).toBeVisible();
  await page.locator('.source-toggle').click();
  await expect(page.locator('cx-source-panel')).toBeVisible();

  const visible = async () => {
    const canvas = (await page.locator('.editor .canvas').boundingBox())!;
    const inspector = (await page.locator('cx-inspector-frame').boundingBox())!;
    return inspector.x - canvas.x;
  };
  await expect.poll(visible).toBeGreaterThanOrEqual(320);
  const divider = page.getByRole('separator', { name: 'Resize the source panel' });
  await expect(divider).toHaveAttribute(
    'aria-valuemax',
    (await divider.getAttribute('aria-valuenow'))!,
  );

  await page.setViewportSize({ width: 1600, height: 700 });
  await expect.poll(visible).toBeGreaterThanOrEqual(320);
  await expect
    .poll(async () => Number(await divider.getAttribute('aria-valuenow')))
    .toBeGreaterThan(459);
});
