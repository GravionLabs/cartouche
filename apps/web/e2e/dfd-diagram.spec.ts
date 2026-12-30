// A data flow diagram against real clicks: make, add, rename, move, undo, save and open.

import { readFile } from 'node:fs/promises';
import { expect, newDiagram, openFile, test } from './fixtures';

test('new, add, rename, move, save and open a data flow diagram', async ({ page }) => {
  const canvas = page.locator('cx-dfd-canvas');
  const nodes = canvas.locator('.f-node');
  await newDiagram(page, 'Data flow diagram');
  await canvas.getByRole('button', { name: 'Add process' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  // The whole name is selected, so that typing replaces it.
  await expect(field).toBeFocused();
  await page.keyboard.type('Take the order');
  await field.press('Enter');

  // The label goes on with the problems found: nothing flows into or out of the process yet.
  const process = canvas.locator('.f-node[aria-label^="Process Take the order"]');
  // Waits until it stays where it is: the view is fitted with an animation.
  await process.click({ trial: true });
  const before = (await process.boundingBox())!;
  const at = { x: before.x + before.width / 2, y: before.y + before.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x, at.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await process.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await process.boundingBox())!.y).toBeCloseTo(before.y, 0);

  await page.locator('[data-action="add-external"]').click();
  await page.locator('[data-action="add-store"]').click();
  await expect(nodes).toHaveCount(3);
  await page.locator('[data-action="add-boundary"]').click();
  await expect(canvas.locator('.f-group[aria-label^="Trust boundary Trust boundary"]')).toHaveCount(
    1,
  );

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.dfd\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  for (const part of ['kind: data-flow-diagram', 'name: Take the order', 'type: store']) {
    expect(content).toContain(part);
  }

  await openFile(page, 'again.dfd.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(nodes).toHaveCount(3);
  await expect(canvas.locator('.f-group')).toHaveCount(1);
});
