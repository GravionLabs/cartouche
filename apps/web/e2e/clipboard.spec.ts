// Copy and paste with the real keys and the real clipboard of the browser, and the picture there.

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

test('copy the picture of the diagram and of the selection', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openFile(page, 'orders.uml.yaml', ORDERS);
  const canvas = page.locator('cx-class-canvas');
  await expect(canvas.locator('.name')).toHaveCount(3);
  /** The size of the PNG on the clipboard. */
  const picture = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const bitmap = await createImageBitmap(await item!.getType('image/png'));
      return { width: bitmap.width, height: bitmap.height };
    });

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Copy orders.png' }).click();
  await expect(page.getByRole('button', { name: 'Copy orders.png' })).toHaveText('Copied');
  const whole = await picture();
  expect(whole.width).toBeGreaterThan(0);
  await page.keyboard.press('Escape');

  await canvas.locator('.name', { hasText: 'Clock' }).click();
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('checkbox', { name: /Selection only/ }).check();
  await page.getByRole('button', { name: 'Copy orders-selection.png' }).click();
  await expect(page.getByRole('button', { name: 'Copy orders-selection.png' })).toHaveText(
    'Copied',
  );
  const selected = await picture();
  expect(selected.width * selected.height).toBeLessThan(whole.width * whole.height);
});
