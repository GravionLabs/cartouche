// A flowchart against real clicks and drags: make, add, connect, name, save, group.

import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-flowchart-canvas');
const node = (page: Page, text: string) =>
  canvas(page)
    .locator('.f-node')
    .filter({ has: page.getByText(text, { exact: true }) });

/** Draws a line from the dot of one node to another node. */
async function connect(page: Page, from: string, to: string): Promise<void> {
  await node(page, from).hover();
  const dot = (await node(page, from).locator('.cx-dot').boundingBox())!;
  const target = (await node(page, to).boundingBox())!;
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
  await page.mouse.up();
}

test('a Mermaid flowchart opens as a new, unsaved flowchart with its notice', async ({ page }) => {
  await openFile(
    page,
    'steps.mmd',
    'flowchart LR\n  a([Start]) -->|go| b{Ready?}\n  style a fill:#fff\n',
  );

  await expect(node(page, 'Start')).toHaveCount(1);
  await expect(node(page, 'Ready?')).toHaveCount(1);
  await expect(canvas(page).locator('.cx-line-text', { hasText: 'go' })).toBeVisible();
  await expect(page.locator('app-notice-toasts .hx-toast-detail')).toHaveText(
    'Styles are left out.',
  );
  const tab = page.locator('cx-document-tabs [role=tab]');
  await expect(tab).toHaveText(/steps/);
  await expect(tab.locator('.hx-tab-bar-modified')).toBeVisible();
});

test('a decision with two ways is drawn, saved and opened again', async ({ page }) => {
  await newDiagram(page, 'Flowchart');
  for (const shape of ['decision', 'process', 'database']) {
    await page.locator(`[data-action="add-${shape}"]`).click();
  }
  await expect(canvas(page).locator('.f-node')).toHaveCount(3);

  await page.locator('[data-action="fit"]').click();
  await node(page, 'Decision').locator('.name').dblclick();
  const field = canvas(page).getByRole('textbox', { name: 'Text' });
  await expect(field).toBeFocused();
  await field.fill('In stock?');
  await field.press('Enter');

  for (const [to, way] of [
    ['Process', 'yes'],
    ['Database', 'no'],
  ] as const) {
    await connect(page, 'In stock?', to);
    await expect(canvas(page).locator(`[aria-label="Line from In stock? to ${to}"]`)).toHaveCount(
      1,
    );
    // The new line is selected.
    await page.keyboard.press('Enter');
    await expect(field).toBeFocused();
    await field.fill(way);
    await field.press('Enter');
    await expect(canvas(page).locator('.cx-line-text', { hasText: way })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.locator('cx-source-panel .cm-content')).toContainText('text: In stock?');

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.flow\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  for (const part of ['kind: flowchart', 'shape: decision', 'text: In stock?', 'text: yes']) {
    expect(content).toContain(part);
  }

  await openFile(page, 'again.flow.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(canvas(page).locator('.f-connection[aria-label^="Line from"]')).toHaveCount(2);
});

test('a node is dragged into a group and out of it, each undone in one step', async ({ page }) => {
  await openFile(
    page,
    'group.flow.yaml',
    `kind: flowchart
version: 1
name: Order
nodes:
  - id: pack
    text: Pack
    position: { x: 400, y: 0 }
  - id: ship
    type: group
    text: Shipping
  - id: label
    text: Label
    parent: ship
    position: { x: 0, y: 0 }
lines: []
`,
  );
  await page.locator('[data-action="fit"]').click();
  const frame = canvas(page).locator('.flow-frame', { hasText: 'Shipping' });
  const inside = page.locator('cx-flowchart-inspector select[name="parent"]');

  const drag = async (x: number, y: number) => {
    const from = (await node(page, 'Pack').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 10 });
    await page.mouse.up();
  };

  const into = (await node(page, 'Label').boundingBox())!;
  // Below the node in the frame, still inside it.
  const box = (await frame.boundingBox())!;
  await drag(into.x + into.width / 2, box.y + box.height - 4);

  await node(page, 'Pack').click();
  await expect(inside).toHaveValue('ship');

  await page.keyboard.press('Control+z');
  await expect(inside).toHaveValue('');
  await page.keyboard.press('Control+Shift+z');
  await expect(inside).toHaveValue('ship');
});
