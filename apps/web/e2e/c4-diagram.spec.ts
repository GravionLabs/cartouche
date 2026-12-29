// A C4 diagram against real clicks: make, add, rename, save, open and drop, move a boundary with
// what it holds, and draw, move and delete relations.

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

test('draw a relation with its text, move its ends, give drags up and delete it', async ({
  page,
}) => {
  // Wide enough that the inspector of a selected relation covers no element.
  await page.setViewportSize({ width: 1800, height: 900 });
  const canvas = page.locator('cx-c4-canvas');
  await openFile(
    page,
    'relations.c4.yaml',
    `kind: c4-diagram
version: 1
name: Relations
elements:
  - id: customer
    type: person
    name: Customer
    position: { x: 0, y: 0 }
  - id: shop
    name: Shop
    position: { x: 360, y: 0 }
  - id: bank
    name: Bank
    position: { x: 0, y: 320 }
  - id: later
    type: boundary
    name: Later
    position: { x: 360, y: 320 }
`,
  );
  const node = (label: string) => canvas.locator(`.f-node[aria-label^="${label}"]`);
  const relation = (label: string) => canvas.locator(`.f-connection[aria-label^="${label}"]`);
  const relations = canvas.locator('.f-connection[aria-label^="Relation"]');
  const modified = page.locator('.hx-tab-bar-tab-modified');
  /** Presses on `from` and drags to the middle of `to`, without letting go. */
  const drag = async (from: Locator, to: Locator) => {
    const start = await middle(from);
    const end = await middle(to);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 10 });
  };
  const dotOf = async (element: Locator) => {
    // A click beside everything: the selected element has a panel over the canvas.
    await page.keyboard.press('Escape');
    await element.hover();
    return element.locator(':scope > .cx-dot');
  };
  const handle = (end: 'start' | 'end') =>
    canvas.locator(`.f-connection.f-selected circle[f-connection-drag-handle-${end}]`);

  await expect(node('Boundary Later').locator('.cx-dot')).toHaveCount(0);

  // Escape while drawing changes nothing.
  await drag(await dotOf(node('Person Customer')), node('System Shop'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(relations).toHaveCount(0);
  await expect(modified).toHaveCount(0);

  // A boundary is no target.
  await drag(await dotOf(node('Person Customer')), node('Boundary Later'));
  await page.mouse.up();
  await expect(relations).toHaveCount(0);

  await drag(await dotOf(node('Person Customer')), node('System Shop'));
  await page.mouse.up();
  const field = canvas.getByRole('textbox', { name: 'Text' });
  await expect(field).toBeFocused();
  await page.keyboard.type('orders');
  await field.press('Enter');
  await expect(relation('Relation from Customer to Shop, orders')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(relations).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(relations).toHaveCount(1);

  await relations.locator('.cx-line-text').click();
  // Escape while moving an end changes nothing.
  await drag(handle('end'), node('System Bank'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(relation('Relation from Customer to Shop')).toHaveCount(1);

  await drag(handle('end'), node('System Bank'));
  await page.mouse.up();
  await expect(relation('Relation from Customer to Bank')).toHaveCount(1);
  await drag(handle('start'), node('System Shop'));
  await page.mouse.up();
  await expect(relation('Relation from Shop to Bank')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(relation('Relation from Customer to Bank')).toHaveCount(1);

  await page.keyboard.press('Escape');
  await relations.locator('.cx-line-text').click();
  await page.keyboard.press('Delete');
  await expect(relations).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(relations).toHaveCount(1);
});

test('drop a system into a boundary and out again, and give a drag up with Escape', async ({
  page,
}) => {
  const canvas = page.locator('cx-c4-canvas');
  await openFile(
    page,
    'drop.c4.yaml',
    `kind: c4-diagram
version: 1
name: Drop
elements:
  - id: platform
    type: boundary
    name: Platform
    position: { x: 40, y: 80 }
  - id: shop
    name: Shop
    position: { x: 420, y: 80 }
  - id: bank
    name: Bank
    position: { x: 420, y: 320 }
relations:
  - id: pays
    from: shop
    to: bank
`,
  );
  const shop = canvas.locator('.f-node[aria-label="System Shop"]');
  const boundary = canvas.locator('.f-node[aria-label^="Boundary Platform"]');
  const group = canvas.locator('.f-group');
  const relations = canvas.locator('.f-connection[aria-label^="Relation from Shop to Bank"]');
  const marked = canvas.locator('.drop-target');
  const over = async (to: { x: number; y: number }) => {
    const at = await middle(shop);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
  };
  await middle(shop);
  const start = (await shop.boundingBox())!;

  await over(await middle(boundary));
  await expect(marked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(marked).toHaveCount(0);
  await page.mouse.up();
  await expect(group).toHaveCount(0);
  await expect.poll(async () => (await shop.boundingBox())!.x).toBeCloseTo(start.x, 0);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  await over(await middle(boundary));
  await page.mouse.up();
  await expect(group).toHaveAttribute('aria-label', /^Boundary Platform/);
  await expect(canvas.getByRole('status')).toHaveText('Shop moved into Platform');
  await expect(relations).toHaveCount(1);

  // Below the boundary, outside.
  const frame = (await group.boundingBox())!;
  await over({ x: frame.x + frame.width / 2, y: frame.y + frame.height + 80 });
  await page.mouse.up();
  await expect(group).toHaveCount(0);
  await expect(canvas.getByRole('status')).toHaveText('Shop moved out of Platform');
  await expect(relations).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(group).toHaveCount(1);
});

test('a line let go on the empty canvas adds an element, then asks for its name and text', async ({
  page,
}) => {
  const canvas = page.locator('cx-c4-canvas');
  await openFile(
    page,
    'next.c4.yaml',
    `kind: c4-diagram
version: 1
name: Next
elements:
  - { id: shop, name: Shop }
`,
  );
  const shop = canvas.locator('.f-node[aria-label^="System Shop"]');
  await middle(shop);
  const box = (await shop.boundingBox())!;
  await shop.hover();
  const from = await middle(shop.locator('.cx-dot'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, box.y + box.height + 100, { steps: 10 });
  await page.mouse.up();

  const menu = page.getByRole('menu', { name: 'Add the next element' });
  await expect(menu.getByRole('menuitem', { name: 'System' })).toBeFocused();
  await page.keyboard.press('Enter');

  // The name first, then the text of the relation.
  const name = canvas.getByRole('textbox', { name: 'Name' });
  await expect(name).toBeFocused();
  await page.keyboard.type('Bank');
  await page.keyboard.press('Enter');
  await expect(canvas.getByRole('textbox', { name: 'Text' })).toBeFocused();
  await page.keyboard.type('pays with');
  await page.keyboard.press('Enter');
  const relation = canvas.locator('.f-connection[aria-label^="Relation"]');
  await expect(relation).toHaveAttribute('aria-label', 'Relation from Shop to Bank, pays with');

  // One step of undo.
  await page.keyboard.press('Control+z');
  await expect(canvas.locator('.f-node')).toHaveCount(1);
  await expect(relation).toHaveCount(0);
});
