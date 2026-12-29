// The choices of the export menu in a browser: only there is a PNG really drawn.

import { readFile } from 'node:fs/promises';
import { expect, openFile, test } from './fixtures';

const ORDERS = `kind: class-diagram
version: 1
name: Orders
classes:
  - { id: order, name: Order }
`;

test('download a dark PNG without a background, chosen with the keyboard', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', ORDERS);
  await expect(page.locator('cx-class-canvas .name')).toHaveText(['Order']);
  const exportButton = page.getByRole('button', { name: 'Export' });
  const radio = (group: string, name: string) =>
    page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true });

  await exportButton.press('Enter');
  // The menu opens once the exporters have made their files.
  await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible();
  // Tab reaches each group at its checked radio; the arrows choose within it.
  await page.keyboard.press('Tab');
  await expect(radio('Theme', 'Light')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(radio('Theme', 'Dark')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(radio('Background', 'None')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  await expect(radio('PNG size', '1×')).toBeChecked();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download orders.png' }).press('Enter');
  const png = await readFile(await (await download).path());
  const picture = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const colors = new Set<string>();
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] === 255) colors.add(data.slice(at, at + 3).join());
    }
    return { cornerAlpha: data[3], darkCard: colors.has('32,33,39'), width: bitmap.width };
  }, png.toString('base64'));

  expect(picture.cornerAlpha).toBe(0);
  // The fill of a card in the dark theme, #202127.
  expect(picture.darkCard).toBe(true);

  // Remembered over a reload, and the size was 1, half of the first choice.
  await page.reload();
  await openFile(page, 'orders.uml.yaml', ORDERS);
  await exportButton.click();
  await expect(radio('Theme', 'Dark')).toBeChecked();
  await expect(radio('Background', 'None')).toBeChecked();
  await expect(radio('PNG size', '1×')).toBeChecked();
  await radio('PNG size', '2×').check();
  const again = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download orders.png' }).click();
  const doubled = await readFile(await (await again).path());
  // The width of a PNG is in its header.
  expect(doubled.readUInt32BE(16)).toBeGreaterThanOrEqual(2 * picture.width - 1);
});
