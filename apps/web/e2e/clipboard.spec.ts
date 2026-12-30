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

test('copy a class with its note from one tab into another', async ({ page }) => {
  const note = '  - { id: why, type: note, text: Kept for a year, to: order }\n';
  await openFile(page, 'orders.uml.yaml', `${ORDERS}annotations:\n${note}`);
  const canvas = page.locator('cx-class-canvas');
  await expect(canvas.locator('.cx-note')).toHaveCount(1);
  await canvas.locator('.name', { hasText: 'Order' }).click();
  await page.keyboard.press('ControlOrMeta+c');

  await openFile(page, 'other.uml.yaml', OTHER);
  await expect(canvas.locator('.name')).toHaveText(['Here']);
  await expect(canvas.locator('.cx-note')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+v');

  await expect(canvas.locator('.name')).toHaveText(['Here', 'Order']);
  await expect(canvas.getByLabel('Note on Class Order: Kept for a year')).toHaveCount(1);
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

test('copy and paste through the context menu', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openFile(page, 'orders.uml.yaml', ORDERS);
  const canvas = page.locator('cx-class-canvas');
  const names = canvas.locator('.name');
  await expect(names).toHaveText(['Order', 'Line', 'Clock']);

  await names.filter({ hasText: 'Clock' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);

  // The bottom left corner is free of cards and panels.
  const flow = canvas.locator('f-flow');
  const { height } = (await flow.boundingBox())!;
  await flow.click({ button: 'right', position: { x: 20, y: height - 20 } });
  await page.getByRole('menuitem', { name: 'Paste' }).click();
  await expect(names).toHaveText(['Order', 'Line', 'Clock', 'Clock']);

  // By keyboard, for the selection, which is what was pasted.
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(flow).toBeFocused();

  // A right click in a selection of several keeps it, and the menu acts on all of it.
  await page.keyboard.press('ControlOrMeta+a');
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(4);
  await names.first().click({ button: 'right' });
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(4);
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(names).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(names).toHaveCount(4);

  // On a line.
  const onLine = await canvas
    .locator('.f-connection .f-connection-path')
    .first()
    .evaluate((path: SVGPathElement) => {
      const middle = path.getPointAtLength(path.getTotalLength() / 2);
      const { x, y } = middle.matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
  await page.mouse.click(onLine.x, onLine.y, { button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeEnabled();
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeDisabled();
  await page.keyboard.press('Escape');

  await names.first().click({ button: 'right' });
  const menu = (await page.getByRole('menu').boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(viewport.width);
  expect(menu.y + menu.height).toBeLessThanOrEqual(viewport.height);
});
