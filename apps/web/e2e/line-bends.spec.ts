// The handles on the bends of a relation in a real layout, at a zoom other than 100 %.

import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const DIAGRAM = `kind: class-diagram
version: 1
name: Bends
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 400, y: 300 } }
relations:
  - { id: a-b, kind: association, from: a, to: b, bends: [{ x: 250, y: 150 }] }
`;

const relation = (page: Page) => page.locator('cx-class-canvas .f-connection[data-cx-id="a-b"]');
const bends = (page: Page) => page.getByRole('button', { name: /^Bend \d of \d$/ });
const middles = (page: Page) => page.getByRole('button', { name: /^Add a bend in piece/ });

const middleOf = async (of: Locator) => {
  const { x, y, width, height } = (await of.boundingBox())!;
  return { x: x + width / 2, y: y + height / 2 };
};

/** The zoom and the place of the view, and where the cards are in it. */
const view = (page: Page) =>
  page
    .locator('cx-class-canvas .f-canvas, cx-class-canvas .f-node')
    .evaluateAll((all) => all.map((element) => getComputedStyle(element).transform));

/** How far the drawn line is from a point of the window. */
const distance = (page: Page, point: { x: number; y: number }) =>
  relation(page)
    .locator('.f-connection-path')
    .evaluate((element, { x, y }) => {
      const path = element as SVGPathElement;
      const matrix = path.getScreenCTM()!;
      const length = path.getTotalLength();
      let nearest = Infinity;
      for (let at = 0; at <= length; at += 1) {
        const on = path.getPointAtLength(at).matrixTransform(matrix);
        nearest = Math.min(nearest, Math.hypot(on.x - x, on.y - y));
      }
      return nearest;
    }, point);

test('a bend is dragged, added and removed at another zoom', async ({ page }) => {
  await openFile(page, 'bends.uml.yaml', DIAGRAM);
  // The view is fitted once the file is drawn.
  await page.locator('cx-class-canvas .f-node').last().click({ trial: true });
  const spot = await relation(page)
    .locator('.f-connection-path')
    .evaluate((element) => {
      const path = element as SVGPathElement;
      const { x, y } = path
        .getPointAtLength(path.getTotalLength() * 0.3)
        .matrixTransform(path.getScreenCTM()!);
      return { x, y };
    });
  await page.mouse.click(spot.x, spot.y);
  await expect(relation(page)).toHaveClass(/f-selected/);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await expect(bends(page)).toHaveCount(1);
  await expect(middles(page)).toHaveCount(2);
  const scale = await page
    .locator('cx-class-canvas .f-canvas')
    .evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
  expect(scale).toBeLessThan(0.95);
  for (const handle of [...(await bends(page).all()), ...(await middles(page).all())]) {
    const size = async () => {
      const { width, height } = (await handle.boundingBox())!;
      return [Math.round(width), Math.round(height)];
    };
    await expect.poll(size).toEqual([24, 24]);
  }

  const from = await middleOf(bends(page));
  const to = { x: from.x + 40, y: from.y + 30 };
  const before = await view(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.wheel(0, 200);
  // The line passes the pointer, up to the rounding of the bend and of its corner.
  await expect.poll(() => distance(page, to)).toBeLessThan(6);
  expect(await view(page)).toEqual(before);
  await page.mouse.up();
  await expect.poll(() => distance(page, to)).toBeLessThan(6);
  expect(await view(page)).toEqual(before);

  const middle = await middleOf(middles(page).first());
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 25, middle.y + 25, { steps: 6 });
  await page.mouse.up();
  await expect(bends(page)).toHaveCount(2);
  await expect(bends(page).first()).toBeFocused();

  await bends(page).first().dblclick();
  await expect(bends(page)).toHaveCount(1);
  await expect(relation(page)).toHaveCount(1);

  // One step each: the bend is back, gone again, and where it was at first.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(bends(page)).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(bends(page)).toHaveCount(1);
  await expect.poll(async () => Math.round((await middleOf(bends(page))).x - from.x)).toBe(0);
});
