// Printing in a browser: only there is a page really laid out, as the PDF of Chromium.

import type { Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const ORDERS = `kind: class-diagram
version: 1
name: Orders
classes:
  - { id: order, name: Order }
`;

/** Far longer than any sheet of paper. */
const LONG = `kind: sequence-diagram
version: 1
name: Long
participants:
  - { id: a, name: Client, kind: actor }
  - { id: b, name: Server, kind: participant }
messages:
${Array.from({ length: 120 }, (_, i) => `  - { id: m${i}, from: a, to: b, text: call ${i}, kind: sync }`).join('\n')}
`;

/** Presses Ctrl+P without the dialog of the browser, and gives the PDF of what it would print. */
async function printed(page: Page): Promise<string> {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-printed', '');
  });
  await page.keyboard.press('Control+p');
  await expect(page.locator('body[data-printed] > #cx-print-page > svg')).toHaveCount(1);
  await expect(page.locator('#cx-print-page')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#cx-print-page > svg')).toBeVisible();
  await expect(page.locator('app-root')).toBeHidden();
  // Fitted, not cut off: the whole drawing lies on the sheet, which here is the view.
  const drawing = (await page.locator('#cx-print-page > svg').boundingBox())!;
  const view = page.viewportSize()!;
  expect(drawing.y + drawing.height).toBeLessThanOrEqual(view.height);
  expect(drawing.x + drawing.width).toBeLessThanOrEqual(view.width);
  const pdf = await page.pdf({ preferCSSPageSize: true, path: process.env['PRINT_PDF'] });
  return pdf.toString('latin1');
}

const pages = (pdf: string) => pdf.match(/\/Type\s*\/Page\b/g)?.length;
/** Width and height of the first sheet, in points. */
const sheet = (pdf: string) => {
  const [, width, height] = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!;
  return { across: Number(width) > Number(height) };
};

test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium makes a PDF');

test('a diagram is printed alone on one page', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', ORDERS);
  await expect(page.locator('cx-class-canvas .name')).toHaveText(['Order']);

  const pdf = await printed(page);

  expect(pages(pdf)).toBe(1);
});

test('a long sequence diagram is still one page, upright', async ({ page }) => {
  await openFile(page, 'long.uml.yaml', LONG);
  await expect(page.locator('cx-sequence-canvas')).toBeVisible();

  const pdf = await printed(page);

  expect(pages(pdf)).toBe(1);
  expect(sheet(pdf)).toEqual({ across: false });
});
