// An entity-relationship diagram against real clicks: make, relate, move, rename, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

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
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty entity-relationship diagram' }).click();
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

  await page.locator('[data-file="new"]').first().focus();
  await press('Enter');
  await page.getByRole('button', { name: 'Empty entity-relationship diagram' }).focus();
  await press('Enter');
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
