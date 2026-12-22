// Copy and paste with the real keys and the real clipboard of the browser.

import { expect, openFile, test } from './fixtures';

const ORDERS = `kind: class-diagram
version: 1
name: Orders
classes:
  - { id: order, name: Order }
  - { id: line, name: Line }
  - { id: clock, name: Clock }
relations:
  - { id: has, kind: composition, from: order, to: line }
  - { id: reads, kind: dependency, from: order, to: clock }
`;

const OTHER = `kind: class-diagram
version: 1
name: Other
classes:
  - { id: class-1, name: Here }
`;

test('copy classes from one tab and paste them into another', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', ORDERS);
  const canvas = page.locator('cx-class-canvas');
  const names = canvas.locator('.name');
  await expect(names).toHaveText(['Order', 'Line', 'Clock']);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+c');

  await openFile(page, 'other.uml.yaml', OTHER);
  await expect(names).toHaveText(['Here']);
  await page.keyboard.press('ControlOrMeta+v');

  await expect(names).toHaveText(['Here', 'Order', 'Line', 'Clock']);
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(3);
  await expect(canvas.locator('.f-connection')).not.toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+d');
  await expect(names).toHaveText(['Here', 'Order', 'Line', 'Clock', 'Order', 'Line', 'Clock']);
  await page.keyboard.press('ControlOrMeta+x');
  await expect(names).toHaveText(['Here', 'Order', 'Line', 'Clock']);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(names).toHaveText(['Here', 'Order', 'Line', 'Clock', 'Order', 'Line', 'Clock']);
});
