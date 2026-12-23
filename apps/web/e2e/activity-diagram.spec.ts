// An activity diagram against real clicks: make, rename, connect, move, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-activity-canvas');
const nodes = (page: Page) => canvas(page).locator('.f-node');
const node = (page: Page, label: string) => canvas(page).locator(`.f-node[aria-label^="${label}"]`);
const flows = (page: Page) => canvas(page).locator('.f-connection[aria-label^="Flow from "]');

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

test('new, rename, connect, move, save and open an activity diagram', async ({ page }) => {
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty activity diagram' }).click();
  await canvas(page).getByRole('button', { name: 'Add action' }).click();
  await expect(nodes(page)).toHaveCount(1);
  await nodes(page).locator('.name').dblclick();
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await field.fill('Ship');
  await field.press('Enter');
  await page.locator('[data-action="add-start"]').click();
  await expect(nodes(page)).toHaveCount(2);

  const start = node(page, 'Start');
  await start.hover();
  await drag(page, await middle(start.locator('.cx-dot')), await middle(node(page, 'Action Ship')));
  await expect(flows(page)).toHaveAttribute('aria-label', 'Flow from Start to Ship');

  const close = page.getByRole('button', { name: 'Close', exact: true });
  await close.click();
  const action = node(page, 'Action Ship');
  const from = await middle(action);
  await drag(page, from, { x: from.x + 80, y: from.y + 60 });
  await expect.poll(async () => (await action.boundingBox())!.x).toBeGreaterThan(from.x - 40);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: activity-diagram');
  expect(content).toContain('position:');

  await openFile(page, 'again.uml.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(flows(page)).toHaveCount(1);
});
