// A use case diagram against real clicks: make, rename, move a system with its use cases, delete a
// relation, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename, save and open a use case diagram', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  const nodes = canvas.locator('.f-node');
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty use case diagram' }).click();
  await canvas.getByRole('button', { name: 'Add use case' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Pay');
  await field.press('Enter');
  await page.locator('[data-action="add-actor"]').click();
  await page.locator('[data-action="add-system"]').click();
  // An empty system is a group too.
  await expect(nodes).toHaveCount(2);
  await expect(canvas.locator('.f-group')).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: use-case-diagram');
  expect(content).toContain('name: Pay');

  await openFile(page, 'again.uml.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(nodes).toHaveCount(2);
  await expect(canvas.locator('.f-group')).toHaveCount(1);
});

test('move a system with its use cases and delete a relation', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'shop.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
`,
  );
  const useCase = canvas.locator('.f-node[aria-label="Use case Order"]');
  await middle(useCase);
  const before = (await useCase.boundingBox())!;

  // By its heading, not by the use case inside it.
  const heading = await middle(canvas.locator('.f-group .element-system > .name'));
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(heading.x, heading.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await useCase.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  const relation = canvas.locator(
    '.f-connection[aria-label^="Association from Customer to Order"]',
  );
  await expect(relation).toHaveCount(1);
  await relation.focus();
  await page.keyboard.press('Delete');
  await expect(relation).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(relation).toHaveCount(1);
});

test('an empty system hides neither a use case nor a line on it', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'covered.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 100 }
  - id: order
    name: Order
    position: { x: 260, y: 130 }
  - id: pay
    name: Pay
    position: { x: 600, y: 130 }
  - id: empty
    type: system
    name: Empty
    position: { x: 220, y: 80 }
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: pays
    kind: association
    from: customer
    to: pay
`,
  );
  const useCase = canvas.locator('.f-node[aria-label="Use case Order"]');
  // A trial click fails where something else lies over the middle of the element.
  await useCase.click({ trial: true });

  // The line to `Pay` is what lies on top where it crosses the system.
  const system = canvas.locator('.f-group[aria-label="System Empty"]');
  await middle(system.locator('.name'));
  const line = canvas.locator('.f-connection[aria-label^="Association from Customer to Pay"]');
  const onTop = await line.evaluate((connection) => {
    const frame = document.querySelector('cx-use-case-canvas .element-system')!;
    const { left, right } = frame.getBoundingClientRect();
    return [...connection.querySelectorAll('path')].some((path) => {
      const length = path.getTotalLength();
      const matrix = path.getScreenCTM()!;
      for (let at = 0; at <= length; at += 2) {
        const point = path.getPointAtLength(at).matrixTransform(matrix);
        if (point.x < left + 4 || point.x > right - 4) continue;
        if (connection.contains(document.elementFromPoint(point.x, point.y))) return true;
      }
      return false;
    });
  });
  expect(onTop).toBe(true);
});
