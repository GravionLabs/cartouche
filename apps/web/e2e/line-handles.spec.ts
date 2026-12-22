// The handles at the ends of a selected line, in a real layout: WCAG 2.2, 2.5.8 target size.

import type { Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const DIAGRAM = `kind: class-diagram
version: 1
name: Handles
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 0, y: 300 } }
  - { id: c, name: C, position: { x: 400, y: 300 } }
relations:
  - { id: a-b, kind: association, from: a, to: b }
`;

const relation = (page: Page) =>
  page.locator('cx-class-canvas .f-connection[aria-label*=" from "]');

interface Spot {
  readonly x: number;
  readonly y: number;
}

/**
 * The centers of the squares of 24 px around a handle in which every point hits it, sorted by their
 * distance from the center of the handle.
 */
async function squares(page: Page, end: 'start' | 'end'): Promise<Spot[]> {
  return page.evaluate((selector) => {
    const handle = document.querySelector(selector)!;
    const box = handle.getBoundingClientRect();
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const hits = (x: number, y: number) => document.elementFromPoint(x, y) === handle;
    const inside = (x: number, y: number) => {
      for (let dx = -12; dx <= 12; dx += 1) {
        for (let dy = -12; dy <= 12; dy += 1) if (!hits(x + dx, y + dy)) return false;
      }
      return true;
    };
    const found: { x: number; y: number }[] = [];
    for (let dx = -20; dx <= 20; dx += 1) {
      for (let dy = -20; dy <= 20; dy += 1) {
        if (inside(center.x + dx, center.y + dy))
          found.push({ x: center.x + dx, y: center.y + dy });
      }
    }
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - center.x, p.y - center.y);
    return found.sort((a, b) => far(a) - far(b));
  }, `.f-connection.f-selected circle[f-connection-drag-handle-${end}]`);
}

test('an end of a selected line is hit on 24 px and dragged from the rim', async ({ page }) => {
  await openFile(page, 'handles.uml.yaml', DIAGRAM);
  await expect(relation(page)).toHaveAttribute('aria-label', 'Association from A to B');
  // The view is fitted once the file is drawn.
  await page.locator('cx-class-canvas .f-node').last().click({ trial: true });
  const line = (await relation(page).locator('.f-connection-path').boundingBox())!;
  await page.mouse.click(line.x + line.width / 2, line.y + line.height / 2);
  await expect(relation(page)).toHaveClass(/f-selected/);

  expect((await squares(page, 'start')).length).toBeGreaterThan(0);
  const [spot] = await squares(page, 'end');
  expect(spot).toBeDefined();

  // From a corner of the square, far outside the 8 px f-flow knows.
  const target = (await page.locator('cx-class-canvas .f-node').last().boundingBox())!;
  await page.mouse.move(spot!.x + 11, spot!.y - 11);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(relation(page)).toHaveAttribute('aria-label', 'Association from A to C');
});
