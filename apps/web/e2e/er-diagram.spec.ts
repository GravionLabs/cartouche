// An entity-relationship diagram against real clicks: make, relate, move, rename, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test, newDiagram, newDiagramByKeyboard } from './fixtures';

const canvas = (page: Page) => page.locator('cx-er-canvas');
const entities = (page: Page) => canvas(page).locator('.f-node');
const entity = (page: Page, name: string) =>
  entities(page).filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
const relationships = (page: Page) => canvas(page).locator('.f-connection[aria-label*=" from "]');

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

async function rename(page: Page, node: Locator, name: string): Promise<void> {
  await node.locator('.name').dblclick();
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await field.fill(name);
  await field.press('Enter');
  await expect(entity(page, name)).toBeVisible();
}

test('new, relate, move, save and open an entity-relationship diagram', async ({ page }) => {
  await newDiagram(page, 'Entity-relationship diagram');
  await canvas(page).getByRole('button', { name: 'Add entity' }).click();
  await expect(entities(page)).toHaveCount(1);
  await rename(page, entities(page), 'Customer');
  await page.locator('[data-action="add-entity"]').click();
  await rename(page, entity(page, 'Entity'), 'Order');

  await entity(page, 'Customer').hover();
  await drag(
    page,
    await middle(entity(page, 'Customer').locator('.cx-dot')),
    await middle(entity(page, 'Order')),
  );
  await page.getByRole('button', { name: 'Add relationship' }).click();
  await expect(relationships(page)).toHaveAttribute(
    'aria-label',
    'Relationship from Customer (exactly one) to Order (zero or many)',
  );

  const before = (await entity(page, 'Order').boundingBox())!;
  const start = await middle(entity(page, 'Order'));
  await drag(page, start, { x: start.x + 160, y: start.y + 40 });
  await expect
    .poll(async () => (await entity(page, 'Order').boundingBox())!.x)
    .toBeGreaterThan(before.x + 100);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.er\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: er-diagram');
  expect(content).toContain('position:');

  await openFile(page, 'again.er.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(relationships(page)).toHaveCount(1);
});

test('draw an entity-relationship diagram without the mouse', async ({ page }) => {
  const press = (key: string) => page.keyboard.press(key);
  /** Waits for the field of a new or renamed entity, types the name and confirms it. */
  const name = async (text: string) => {
    const field = canvas(page).getByRole('textbox', { name: 'Name' });
    await expect(field).toBeFocused();
    await field.fill(text);
    await press('Enter');
    await expect(entity(page, text)).toBeVisible();
  };

  await newDiagramByKeyboard(page, 'Entity-relationship diagram');
  await canvas(page).getByRole('button', { name: 'Add entity' }).focus();
  await press('Enter');
  await expect(entities(page)).toHaveCount(1);
  await canvas(page).locator('f-flow').focus();
  await press('F2');
  await name('Customer');

  await press('n');
  await name('Order');
  await expect(entities(page)).toHaveCount(2);

  await press('c');
  await press('Enter');
  await page.getByRole('button', { name: 'Add relationship' }).focus();
  await press('Enter');
  await expect(relationships(page)).toHaveAttribute('aria-label', /from Order .* to Customer /);
});

test('add and edit attributes on the card of an entity', async ({ page }) => {
  const press = (key: string) => page.keyboard.press(key);
  const attributes = () => entity(page, 'Customer').locator('.attribute');
  const added = () => canvas(page).getByRole('textbox', { name: 'New attribute' });
  const line = () => canvas(page).getByRole('textbox', { name: 'Attribute', exact: true });

  await newDiagram(page, 'Entity-relationship diagram');
  await canvas(page).getByRole('button', { name: 'Add entity' }).click();
  await rename(page, entities(page), 'Customer');

  await entity(page, 'Customer').locator('.name').click();
  await canvas(page).getByRole('button', { name: 'Attribute', exact: true }).click();
  await expect(added()).toBeFocused();
  await added().fill('id: uuid key');
  await press('Enter');
  await added().fill('email: text');
  await press('Enter');
  await press('Enter');
  await expect(attributes()).toHaveText(['id', 'email']);

  await press('a');
  await added().fill('city: text');
  await press('Enter');
  await press('Escape');
  await expect(attributes()).toHaveText(['id', 'email', 'city']);

  await attributes().nth(1).dblclick();
  await expect(line()).toHaveValue('email: text');
  await line().fill('mail: text unique');
  // Another row, without leaving the field first: the typed line is kept.
  await attributes().nth(1).dblclick();
  await expect(line()).toHaveValue('city: text');
  await press('Escape');
  await expect(attributes()).toHaveText(['id', 'mail', 'city']);

  // Without the mouse: from the diagram into the card, down a row, and edit it.
  await canvas(page).locator('f-flow').focus();
  await press('Tab');
  await press('ArrowDown');
  await press('F2');
  await expect(line()).toHaveValue('mail: text unique');
  await line().fill('e-mail: text');
  await press('Enter');
  await expect(attributes()).toHaveText(['id', 'e-mail', 'city']);
  await press('Enter');
  await expect(line()).toHaveValue('e-mail: text');
  await press('Escape');

  await canvas(page).locator('f-flow').focus();
  await press('Control+z');
  await expect(attributes()).toHaveText(['id', 'mail', 'city']);

  // A line typed for a new attribute is kept when another entity is clicked.
  await page.locator('[data-action="add-entity"]').click();
  await entity(page, 'Customer').locator('.name').click();
  await press('a');
  await added().fill('zip: text');
  await entity(page, 'Entity').locator('.name').click();
  await expect(added()).toHaveCount(0);
  await expect(attributes()).toHaveText(['id', 'mail', 'city', 'zip']);
  await entity(page, 'Customer').locator('.name').click();

  await press('v');
  await expect(canvas(page).getByRole('button', { name: 'Attribute', exact: true })).toHaveCount(0);
  await attributes().nth(1).dblclick();
  await expect(line()).toHaveCount(0);
});
