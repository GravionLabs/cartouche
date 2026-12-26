// A deployment diagram against real clicks: make, add, rename, move a node with what is inside,
// delete a relation, save, drop a file and get the draft back after a reload.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

const SHOP = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: server
    name: Server
    stereotype: device
  - id: orders
    type: artifact
    name: orders.jar
    parent: server
    position: { x: 40, y: 80 }
  - id: database
    name: Database
    position: { x: 420, y: 40 }
relations:
  - id: stores
    kind: communication-path
    from: server
    to: database
    label: TCP
`;

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename and save a deployment diagram', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  const nodes = canvas.locator('.f-node');
  await newDiagram(page, 'Deployment diagram');
  await canvas.getByRole('button', { name: 'Add node' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  // The whole name is selected, so that typing replaces it.
  await expect(field).toBeFocused();
  await page.keyboard.type('Gateway');
  await field.press('Enter');
  await page.locator('[data-action="add-artifact"]').click();
  await expect(nodes).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: deployment-diagram');
  expect(content).toContain('name: Gateway');
  expect(content).toContain('type: artifact');
});

test('open, move a node with what is inside, delete a relation and undo', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  await openFile(page, 'shop.uml.yaml', SHOP);
  const orders = canvas.locator('.f-node[aria-label="Artifact orders.jar"]');
  await middle(orders);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);
  const before = (await orders.boundingBox())!;

  // By its heading, not by the artifact inside it.
  const heading = await middle(canvas.locator('.f-group .heading'));
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(heading.x, heading.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await orders.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  const relation = canvas.locator('.f-connection[aria-label^="Communication path from Server"]');
  await expect(relation).toHaveCount(1);
  await relation.focus();
  await page.keyboard.press('Delete');
  await expect(relation).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(relation).toHaveCount(1);

  await page.locator('.source-toggle').click();
  await expect(page.locator('cx-source-panel .cm-content')).toContainText('deployment-diagram');
});

test('a dropped file opens, and a change is there again after a reload', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  const data = await page.evaluateHandle((content) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([content], 'shop.uml.yaml', { type: 'text/yaml' }));
    return transfer;
  }, SHOP);
  for (const type of ['dragenter', 'dragover', 'drop']) {
    await page.locator('body').dispatchEvent(type, { dataTransfer: data });
  }
  await expect(canvas.locator('.f-node')).toHaveCount(2);

  await page.locator('[data-action="add-node"]').click();
  await expect(canvas.locator('.f-node')).toHaveCount(3);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage).some(
          ([key, value]) => key.startsWith('cartouche-draft:') && value.includes('Node'),
        ),
      ),
    )
    .toBe(true);
  // The browser asks before a page with unsaved changes is left.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(canvas.locator('.f-node')).toHaveCount(3);
});
