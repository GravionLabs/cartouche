// A C4 diagram against real clicks: make, add, rename, save, open and drop, and move a boundary with
// what it holds.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename, save, open and drop a C4 diagram', async ({ page }) => {
  const canvas = page.locator('cx-c4-canvas');
  const nodes = canvas.locator('.f-node');
  await newDiagram(page, 'C4 diagram');
  await canvas.getByRole('button', { name: 'Add system' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  // The whole name is selected, so that typing replaces it.
  await expect(field).toBeFocused();
  await page.keyboard.type('Shop');
  await field.press('Enter');
  await page.locator('[data-action="add-person"]').click();
  await expect(nodes).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.c4\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: c4-diagram');
  expect(content).toContain('name: Shop');

  await openFile(page, 'again.c4.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(nodes).toHaveCount(2);

  const dropped = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'dropped.c4.yaml'));
    return data;
  }, content);
  await canvas.dispatchEvent('dragover', { dataTransfer: dropped });
  await canvas.dispatchEvent('drop', { dataTransfer: dropped });
  await expect(page.getByRole('tab')).toHaveCount(3);
});

test('move a boundary with what it holds and undo that', async ({ page }) => {
  const canvas = page.locator('cx-c4-canvas');
  await openFile(
    page,
    'platform.c4.yaml',
    `kind: c4-diagram
version: 1
name: Platform
elements:
  - id: platform
    type: boundary
    name: Platform
  - id: web
    type: container
    name: Web
    parent: platform
    position: { x: 40, y: 80 }
  - id: db
    type: container
    name: Orders
    shape: database
    parent: platform
    position: { x: 300, y: 80 }
relations:
  - id: stores
    from: web
    to: db
    text: stores
`,
  );
  const web = canvas.locator('.f-node[aria-label="Container Web"]');
  await middle(web);
  const before = (await web.boundingBox())!;
  await expect(canvas.locator('cx-relation-legend li')).toHaveCount(3);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  // By its heading, not by what is inside.
  const heading = await middle(canvas.locator('.f-group .name'));
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(heading.x, heading.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await web.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await web.boundingBox())!.y).toBeCloseTo(before.y, 0);
});
