// An activity diagram against real clicks: make, rename, connect, move, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test, newDiagram } from './fixtures';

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
  await newDiagram(page, 'Activity diagram');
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

const LANED = `kind: activity-diagram
version: 1
name: Order
lanes:
  - id: sales
    name: Sales
  - id: stock
    name: Stock
nodes:
  - id: take
    name: Take order
    lane: sales
  - id: pick
    name: Pick
    lane: stock
flows:
  - id: one
    from: take
    to: pick
`;

test('drags a node into another lane, and not when Escape ends the drag', async ({ page }) => {
  await openFile(page, 'lanes.uml.yaml', LANED);
  const lane = (name: string) => canvas(page).locator(`.f-group[aria-label="Lane ${name}"]`);
  await expect(lane('Sales')).toBeVisible();
  const action = node(page, 'Action Take order');
  const said = canvas(page).locator('.announcement');
  const marked = canvas(page).locator('.activity-lane.drop-target');

  // A press on a lane is one on the empty canvas: it selects nothing and drags the view.
  const inLane = (await lane('Stock').boundingBox())!;
  const empty = { x: inLane.x + inLane.width / 2, y: inLane.y + inLane.height - 6 };
  const before = (await lane('Stock').boundingBox())!.x;
  await drag(page, empty, { x: empty.x + 40, y: empty.y });
  await expect.poll(async () => (await lane('Stock').boundingBox())!.x).toBeCloseTo(before + 40, 0);
  await expect(canvas(page).locator('.f-selected')).toHaveCount(0);

  const from = await middle(action);
  const stock = (await lane('Stock').boundingBox())!;
  const to = { x: stock.x + stock.width / 2, y: from.y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await expect(marked).toHaveText('Stock');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(marked).toHaveCount(0);
  await expect.poll(async () => (await middle(action)).x).toBeCloseTo(from.x, 0);
  await expect(said).toHaveText('');

  await drag(page, await middle(action), to);
  await expect(said).toHaveText('Take order moved into lane Stock');
  await expect(marked).toHaveCount(0);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const content = await readFile(await (await download).path(), 'utf8');
  expect(content.match(/lane: stock/g)).toHaveLength(2);
});

test('adds the next node where a flow is let go, at another zoom', async ({ page }) => {
  await openFile(
    page,
    'next.uml.yaml',
    `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: take, name: Take order, position: { x: 0, y: 0 } }
  - { id: done, type: final, position: { x: 48, y: 200 } }
`,
  );
  await middle(node(page, 'Action Take order'));
  await page.locator('[data-action="zoom-out"]').click();
  await page.locator('[data-action="zoom-out"]').click();
  const take = node(page, 'Action Take order');
  const before = await middle(take);
  const menu = page.getByRole('menu', { name: 'Add the next node' });
  const at = { x: before.x + 220, y: before.y + 30 };

  // Let go, then given up: the click that follows the release does not close the menu.
  await take.hover();
  await drag(page, await middle(take.locator('.cx-dot')), at);
  await expect(menu.getByRole('menuitem', { name: 'Action' })).toBeFocused();
  const box = (await menu.boundingBox())!;
  const window = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(window.width);
  expect(box.y + box.height).toBeLessThanOrEqual(window.height);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(2);

  await take.hover();
  await drag(page, await middle(take.locator('.cx-dot')), at);
  await expect(menu.getByRole('menuitem', { name: 'Action' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill('Paid?');
  await field.press('Enter');

  const added = node(page, 'Decision Paid?');
  await expect(flows(page)).toHaveAttribute('aria-label', 'Flow from Take order to Paid?');
  const [from, to] = [await middle(take), await middle(added)];
  // Measured from the other node, as the view may have moved to show the new one.
  expect(Math.abs(to.x - from.x - 220)).toBeLessThan(2);
  expect(Math.abs(to.y - from.y - 30)).toBeLessThan(2);

  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(2);
  await expect(flows(page)).toHaveCount(0);
});

test('inserts an action into a flow and takes it back', async ({ page }) => {
  await openFile(
    page,
    'insert.uml.yaml',
    `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: take, name: Take order, position: { x: 0, y: 0 } }
  - { id: ship, name: Ship, position: { x: 0, y: 300 } }
flows:
  - { id: go, from: take, to: ship, guard: paid }
`,
  );
  await middle(node(page, 'Action Take order'));
  const flow = flows(page);
  // The line runs straight down: a press below its guard selects it.
  const from = await middle(node(page, 'Action Take order'));
  const to = await middle(node(page, 'Action Ship'));
  await page.mouse.click(from.x, from.y + (to.y - from.y) * 0.75);
  const plus = canvas(page).getByRole('button', { name: 'Insert into the line' });
  const guard = canvas(page).locator('.cx-line-text');
  const [button, text] = [(await plus.boundingBox())!, (await guard.boundingBox())!];
  expect(
    button.y >= text.y + text.height ||
      button.y + button.height <= text.y ||
      button.x >= text.x + text.width ||
      button.x + button.width <= text.x,
  ).toBe(true);

  await plus.click();
  await page.getByRole('menuitem', { name: 'Action' }).click();
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill('Pack');
  await field.press('Enter');

  await expect(node(page, 'Action Pack')).toHaveCount(1);
  await expect(flow).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(2);
  await expect(flow).toHaveAttribute('aria-label', 'Flow from Take order to Ship, [paid]');
});

test('the "+" stays beside the selected node at another zoom and adds the next one', async ({
  page,
}) => {
  await openFile(
    page,
    'plus.uml.yaml',
    `kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: take, name: Take order, position: { x: 0, y: 0 } }
`,
  );
  const take = node(page, 'Action Take order');
  await middle(take);
  await take.click();
  const plus = canvas(page).getByRole('button', { name: 'Add the next node after Take order' });
  /** How far below the node the "+" is, and how far from its middle. */
  const beside = async () => {
    // Not `middle`: its trial click hovers, and the tooltip of the button would lie over it.
    const [of, at] = [(await take.boundingBox())!, (await plus.boundingBox())!];
    return {
      below: at.y + at.height / 2 - (of.y + of.height),
      aside: Math.abs(at.x + at.width / 2 - (of.x + of.width / 2)),
    };
  };
  for (const step of ['zoom-out', 'zoom-out']) {
    await page.locator(`[data-action="${step}"]`).click();
    await expect.poll(async () => (await beside()).below).toBeLessThan(30);
    expect((await beside()).below).toBeGreaterThan(0);
    expect((await beside()).aside).toBeLessThan(2);
  }

  await canvas(page).locator('f-flow').focus();
  for (let presses = 0; presses < 10; presses++) {
    await page.keyboard.press('Tab');
    if (await plus.evaluate((button) => button === document.activeElement)) break;
  }
  await expect(plus).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Add the next node' });
  await expect(menu.getByRole('menuitem', { name: 'Action' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(nodes(page)).toHaveCount(2);
  await expect(flows(page)).toHaveCount(1);
});
