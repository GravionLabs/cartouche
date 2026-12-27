// Snapping to the grid with a real drag, in a real layout.

import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const DIAGRAM = `kind: class-diagram
version: 1
name: Snap
classes:
  - { id: a, name: A, position: { x: 3, y: 4 } }
  - { id: b, name: B, position: { x: 306, y: 217 } }
`;

const node = (page: Page, id: string) =>
  page.locator(`cx-class-canvas .f-node[data-cx-id="${id}"]`);

/** The place of a node in the diagram, from the translation f-flow gives it. */
const place = (of: Locator) =>
  of.evaluate((element) => {
    const { e, f } = new DOMMatrix(getComputedStyle(element).transform);
    return { x: Math.round(e), y: Math.round(f) };
  });

async function drag(page: Page, of: Locator, dx: number, dy: number, alt = false): Promise<void> {
  const box = (await of.boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + 10 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.up();
  if (alt) await page.keyboard.up('Alt');
}

/** A dot of the normal grid: in the middle of a cell of 20. */
const offDot = (value: number) => (((value - 10) % 20) + 20) % 20;

test('dragged classes land on the grid, together, unless Alt is held', async ({ page }) => {
  await openFile(page, 'snap.uml.yaml', DIAGRAM);
  await page.locator('[data-action=grid]').click();
  await page.locator('[data-grid=snap]').click();
  await page.keyboard.press('Escape');
  const a = node(page, 'a');
  const b = node(page, 'b');
  // The view is fitted once the file is drawn.
  await b.click({ trial: true });
  await b.click({ modifiers: ['ControlOrMeta'] });
  await a.click({ modifiers: ['ControlOrMeta'] });

  await drag(page, a, 71, 53);

  await expect.poll(async () => (await place(a)).x).not.toBe(3);
  const [first, second] = [await place(a), await place(b)];
  expect([offDot(first.x), offDot(first.y)]).toEqual([0, 0]);
  expect([second.x - first.x, second.y - first.y]).toEqual([303, 213]);

  await drag(page, a, 33, 27, true);

  await expect.poll(async () => (await place(a)).x).not.toBe(first.x);
  const free = await place(a);
  expect([offDot(free.x), offDot(free.y)]).not.toEqual([0, 0]);
});
