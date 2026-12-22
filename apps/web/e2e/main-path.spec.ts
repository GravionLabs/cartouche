// The main path of the app: make a diagram, edit it, save it and open it again.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-class-canvas');
const classes = (page: Page) => canvas(page).locator('.f-node');
const classNamed = (page: Page, name: string) =>
  classes(page).filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
const relations = (page: Page) => canvas(page).locator('.f-connection[aria-label*=" from "]');

async function newClassDiagram(page: Page): Promise<void> {
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty class diagram' }).click();
  await expect(canvas(page).getByText('This class diagram is empty.')).toBeVisible();
}

async function rename(page: Page, node: Locator, name: string): Promise<void> {
  await node.click();
  await page.keyboard.press('F2');
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await field.fill(name);
  await field.press('Enter');
  await expect(classNamed(page, name)).toBeVisible();
}

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Draws a line from the dot of a class to another class. */
async function relate(page: Page, from: Locator, to: Locator, kind: string): Promise<void> {
  await from.hover();
  const start = await middle(from.locator('.cx-dot'));
  const end = await middle(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
  await page.locator(`dialog button[data-kind="${kind}"]`).click();
}

async function save(page: Page): Promise<{ name: string; content: string }> {
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  return { name: file.suggestedFilename(), content: await readFile(await file.path(), 'utf8') };
}

test('a link opens an unsaved copy of a sample', async ({ page, appUrl }) => {
  await page.goto(`${appUrl}?sample=observer`);

  await expect(page.getByRole('tab')).toHaveText(/Observer/);
  await expect(classes(page).first()).toBeVisible();
  await expect(page).toHaveURL(appUrl);
});

test('new, edit, undo, switch tabs, save and open again', async ({ page }) => {
  await newClassDiagram(page);
  await canvas(page).getByRole('button', { name: 'Add class' }).click();
  await expect(classes(page)).toHaveCount(1);
  await rename(page, classes(page), 'Order');
  await page.locator('[data-action="add-class"]').click();
  await expect(classes(page)).toHaveCount(2);
  await rename(
    page,
    classes(page).filter({ hasNot: page.getByText('Order', { exact: true }) }),
    'Line',
  );

  await relate(page, classNamed(page, 'Order'), classNamed(page, 'Line'), 'composition');
  await expect(relations(page)).toHaveCount(1);
  await expect(relations(page)).toHaveAttribute('aria-label', 'Composition from Order to Line');

  await rename(page, classNamed(page, 'Line'), 'OrderLine');
  await page.locator('[data-action="undo"]').click();
  await expect(classNamed(page, 'Line')).toBeVisible();
  await expect(classNamed(page, 'OrderLine')).toHaveCount(0);

  const tabs = page.getByRole('tab');
  await newClassDiagram(page);
  await expect(tabs).toHaveCount(2);
  await expect(classes(page)).toHaveCount(0);
  await tabs.first().click();
  await expect(classes(page)).toHaveCount(2);
  await expect(relations(page)).toHaveCount(1);
  await tabs.last().click();
  await expect(classes(page)).toHaveCount(0);
  await tabs.first().click();

  const saved = await save(page);
  expect(saved.name).toMatch(/\.uml\.yaml$/);
  expect(saved.content).toContain('name: Order');
  expect(saved.content).toContain('kind: composition');

  // A fresh page, so that nothing is left of the diagram but the file.
  await page.reload();
  await openFile(page, saved.name, saved.content);
  await expect(classes(page)).toHaveCount(2);
  await expect(classNamed(page, 'Order')).toBeVisible();
  await expect(classNamed(page, 'Line')).toBeVisible();
  await expect(relations(page)).toHaveAttribute('aria-label', 'Composition from Order to Line');
  expect((await save(page)).content).toBe(saved.content);
});
