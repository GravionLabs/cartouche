// A component diagram against real clicks: make, rename, move a package with what is inside, delete
// a relation, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename, save and open a component diagram', async ({ page }) => {
  const canvas = page.locator('cx-component-canvas');
  const nodes = canvas.locator('.f-node');
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty component diagram' }).click();
  await canvas.getByRole('button', { name: 'Add component' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  // The whole name is selected, so that typing replaces it.
  await expect(field).toBeFocused();
  await page.keyboard.type('Orders');
  await field.press('Enter');
  await page.locator('[data-action="add-interface"]').click();
  await expect(nodes).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: component-diagram');
  expect(content).toContain('name: Orders');

  await openFile(page, 'again.uml.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(nodes).toHaveCount(2);
});

test('move a package with what is inside and delete a relation', async ({ page }) => {
  const canvas = page.locator('cx-component-canvas');
  await openFile(
    page,
    'parts.uml.yaml',
    `kind: component-diagram
version: 1
name: Parts
elements:
  - id: shop
    type: package
    name: Shop
  - id: web
    name: Web
    parent: shop
    position: { x: 40, y: 80 }
  - id: api
    type: interface
    name: Api
    position: { x: 400, y: 80 }
relations:
  - id: uses
    kind: requires
    from: web
    to: api
`,
  );
  const group = canvas.locator('.f-group');
  const web = canvas.locator('.f-node[aria-label="Component Web"]');
  await middle(web);
  const before = (await web.boundingBox())!;

  // By its tab, not by the component inside it.
  const tab = await middle(group.locator('.folder-tab'));
  await page.mouse.move(tab.x, tab.y);
  await page.mouse.down();
  await page.mouse.move(tab.x, tab.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await web.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  const relation = canvas.locator('.f-connection[aria-label^="Requires from Web to Api"]');
  await expect(relation).toHaveCount(1);
  await relation.focus();
  await page.keyboard.press('Delete');
  await expect(relation).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(relation).toHaveCount(1);
});
