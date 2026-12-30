// A data flow diagram against real clicks: make, add, rename, move, undo, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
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

test('drop a process into a trust boundary and see its flow marked', async ({ page }) => {
  const canvas = page.locator('cx-dfd-canvas');
  await openFile(
    page,
    'drop.dfd.yaml',
    `kind: data-flow-diagram
version: 1
name: Drop
elements:
  - { id: cloud, type: boundary, name: Cloud, position: { x: 40, y: 80 } }
  - { id: web, name: Web, position: { x: 420, y: 80 } }
  - { id: customer, type: external, name: Customer, position: { x: 420, y: 360 } }
flows:
  - { id: order, from: customer, to: web }
`,
  );
  // The labels go on with the problems found.
  const web = canvas.locator('.f-node[aria-label^="Process Web"]');
  const boundary = canvas.locator('.f-group[aria-label^="Trust boundary Cloud"]');
  const crossing = canvas.locator(
    '.f-connection.cx-thick[aria-label*="across the trust boundary"]',
  );
  // Waits until they stay where they are: the view is fitted with an animation.
  await web.click({ trial: true });
  await boundary.click({ trial: true });
  await expect(crossing).toHaveCount(0);
  const from = (await web.boundingBox())!;
  const to = (await boundary.boundingBox())!;

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await expect(canvas.locator('.drop-target')).toHaveCount(1);
  await page.mouse.up();

  await expect(canvas.getByRole('status')).toHaveText('Web moved into Cloud');
  await expect(crossing).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(crossing).toHaveCount(0);
});

test('draws a flow, and lets a line go on the empty canvas to add a process', async ({ page }) => {
  const canvas = page.locator('cx-dfd-canvas');
  await openFile(
    page,
    'flows.dfd.yaml',
    `kind: data-flow-diagram
version: 1
name: Flows
elements:
  - { id: customer, type: external, name: Customer, position: { x: 0, y: 0 } }
  - { id: billing, type: process, name: Bill, position: { x: 360, y: 0 } }
flows: []
`,
  );
  const customer = canvas.locator('.f-node[aria-label^="External entity Customer"]');
  const billing = canvas.locator('.f-node[aria-label^="Process Bill"]');
  const flows = canvas.locator('.f-connection[aria-label^="Flow"]');
  const middle = async (element: Locator) => {
    // Waits until it stays where it is: the view is fitted with an animation.
    await element.click({ trial: true });
    const box = (await element.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const dragFromCustomerTo = async (to: { x: number; y: number }) => {
    // A click beside everything: the selected element has a panel over the canvas.
    await page.keyboard.press('Escape');
    await customer.hover();
    const from = await middle(customer.locator(':scope > .cx-dot'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    await page.mouse.up();
  };

  await dragFromCustomerTo(await middle(billing));
  const text = canvas.getByRole('textbox', { name: 'Text' });
  await expect(text).toBeFocused();
  await page.keyboard.type('order');
  await page.keyboard.press('Enter');
  await expect(flows).toHaveAttribute('aria-label', 'Flow from Customer to Bill, order');

  const box = (await customer.boundingBox())!;
  await dragFromCustomerTo({ x: box.x + box.width / 2, y: box.y + box.height + 120 });
  const menu = page.getByRole('menu', { name: 'Add the next element' });
  await expect(menu.getByRole('menuitem', { name: 'Process' })).toBeFocused();
  await page.keyboard.press('Enter');
  const name = canvas.getByRole('textbox', { name: 'Name' });
  await expect(name).toBeFocused();
  await page.keyboard.type('Take the order');
  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(canvas.locator('.f-node')).toHaveCount(3);
  await expect(flows).toHaveCount(2);

  // One step of undo.
  await page.keyboard.press('Control+z');
  await expect(canvas.locator('.f-node')).toHaveCount(2);
  await expect(flows).toHaveCount(1);
});
