// An element added from the context menu lies under the pointer, in a real layout at another zoom.

import type { Locator } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const DIAGRAM = `kind: class-diagram
version: 1
name: Add
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 400, y: 300 } }
`;

const middle = async (of: Locator) => {
  const { x, y, width, height } = (await of.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

test('the context menu adds a class where it was opened', async ({ page }) => {
  await openFile(page, 'add.uml.yaml', DIAGRAM);
  const nodes = page.locator('cx-class-canvas .f-node[data-cx-id]');
  const a = page.locator('cx-class-canvas .f-node[data-cx-id="a"]');
  const b = page.locator('cx-class-canvas .f-node[data-cx-id="b"]');
  // The view is fitted once the file is drawn.
  await b.click({ trial: true });
  await page.locator('[data-action="zoom-out"]').click();
  await page.locator('[data-action="zoom-out"]').click();
  await b.click({ trial: true });
  const from = await middle(a);
  // Empty canvas: right of the one class and above the other.
  const point = { x: (await middle(b)).x, y: from.y };

  await page.mouse.click(point.x, point.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Add class' }).click();

  await expect(nodes).toHaveCount(3);
  const added = page.locator(
    'cx-class-canvas .f-node[data-cx-id]:not([data-cx-id="a"]):not([data-cx-id="b"])',
  );
  // From the other class, as the view may have moved to show the new one beside the inspector.
  const off = async () => {
    const [now, other] = [await middle(added), await middle(a)];
    return Math.hypot(now.x - other.x - (point.x - from.x), now.y - other.y - (point.y - from.y));
  };
  try {
    await expect.poll(off).toBeLessThan(3);
  } catch (error) {
    // The test fails now and then in CI (#953): say where everything was.
    const boxes = await Promise.all([a, b, added].map((node) => node.boundingBox()));
    console.log(JSON.stringify({ from, point, a: boxes[0], b: boxes[1], added: boxes[2] }));
    throw error;
  }
});
