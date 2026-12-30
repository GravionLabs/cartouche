// Notes and frames against real clicks: what a press on a frame hits and what goes through it.

import type { Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-class-canvas');

test('a note and a frame are seen and selected, and a class in the frame can be clicked', async ({
  page,
}) => {
  await openFile(
    page,
    'annotated.uml.yaml',
    `kind: class-diagram
version: 1
name: Annotated
packages:
  - { id: domain, name: Domain, position: { x: 0, y: 0 }, size: { width: 500, height: 300 } }
classes:
  - { id: order, name: Order, package: domain, position: { x: 60, y: 100 } }
  - { id: line, name: Line, package: domain, position: { x: 300, y: 100 } }
annotations:
  - { id: why, type: note, text: Kept for ten years, to: order }
  - { id: phase, type: frame, name: Phase 1, color: teal, around: [order, line] }
`,
  );
  const note = canvas(page).locator('.cx-note');
  const frame = canvas(page).locator('.cx-frame');
  const order = canvas(page).locator('.f-node[aria-label="Class Order, in package Domain"]');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('Kept for ten years');
  await expect(frame.getByText('Phase 1')).toBeVisible();

  await note.click();
  await expect(note).toHaveClass(/f-selected/);

  // The border, over the package the frame lies in. `trial` waits for the view to stand still.
  await order.click({ trial: true });
  const box = (await frame.boundingBox())!;
  await page.mouse.click(box.x + 1, box.y + box.height / 2);
  await expect(frame).toHaveClass(/f-selected/);

  await order.click();
  await expect(order).toHaveClass(/f-selected/);
  await expect(frame).not.toHaveClass(/f-selected/);

  await frame.getByText('Phase 1').click();
  await expect(frame).toHaveClass(/f-selected/);

  // Between the classes, inside the frame, the press is one on the package.
  await order.click({ trial: true });
  const now = (await order.boundingBox())!;
  await page.mouse.click(now.x + now.width + 20, now.y + now.height / 2);
  await expect(frame).not.toHaveClass(/f-selected/);
  await expect(canvas(page).locator('.f-group[aria-label="Package Domain"]')).toHaveClass(
    /f-selected/,
  );
});

test('a note is added to a class, stays when the class is deleted, and undo brings both back', async ({
  page,
}) => {
  await openFile(
    page,
    'add.uml.yaml',
    `kind: class-diagram
version: 1
name: Add
classes:
  - { id: order, name: Order, position: { x: 0, y: 0 } }
  - { id: line, name: Line, position: { x: 400, y: 0 } }
`,
  );
  const note = canvas(page).locator('.cx-note');
  const line = note.locator('.cx-note-line line');
  const frame = canvas(page).locator('.cx-frame');
  const classes = canvas(page).locator('.f-node:not(.cx-note)');
  const order = canvas(page).locator('.f-node[data-cx-id="order"]');
  const undo = page.locator('[data-action="undo"]');

  await order.click();
  await page.locator('[data-action="add-note"]').click();
  await expect(note).toHaveClass(/f-selected/);
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(line).toHaveCount(1);

  await order.click();
  await page.keyboard.press('Shift+F');
  await expect(frame).toHaveClass(/f-selected/);
  await expect(page.locator('.cx-frame, .cx-note')).toHaveCount(2);

  // The note loses its line, and the frame its only class: one step.
  await order.click();
  await page.keyboard.press('Delete');
  await expect(classes).toHaveCount(1);
  await expect(note).toHaveCount(1);
  await expect(line).toHaveCount(0);
  await expect(frame).toHaveCount(0);
  await undo.click();
  await expect(classes).toHaveCount(2);
  await expect(line).toHaveCount(1);
  await expect(frame).toHaveCount(1);

  // The note alone, then a free one where the menu is opened.
  await note.click();
  await page.keyboard.press('Delete');
  await expect(note).toHaveCount(0);
  await expect(classes).toHaveCount(2);
  const box = (await order.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height + 120 };
  await page.mouse.click(point.x, point.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Add note' }).click();
  await expect(note).toHaveClass(/f-selected/);
  await expect(line).toHaveCount(0);

  // The free note, the deleted one, the frame and the first note.
  for (let step = 0; step < 4; step++) await undo.click();
  await expect(undo).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.cx-frame, .cx-note')).toHaveCount(0);
  await expect(classes).toHaveCount(2);
});

test('a dragged frame takes its classes along, a note stays where it is dropped, and undo brings all back', async ({
  page,
}) => {
  await openFile(
    page,
    'move.uml.yaml',
    `kind: class-diagram
version: 1
name: Move
classes:
  - { id: order, name: Order, position: { x: 0, y: 0 } }
  - { id: line, name: Line, position: { x: 300, y: 0 } }
  - { id: other, name: Other, position: { x: 0, y: 300 } }
annotations:
  - { id: why, type: note, text: Kept for ten years, position: { x: 300, y: 300 } }
  - { id: phase, type: frame, name: Phase 1, around: [order, line] }
`,
  );
  const at = (id: string) => canvas(page).locator(`[data-cx-id="${id}"]`);
  const undo = page.locator('[data-action="undo"]');
  const boxOf = async (id: string) => (await at(id).boundingBox())!;
  const places = async () => {
    const ids = ['order', 'line', 'other', 'why', 'phase'];
    const boxes = await Promise.all(ids.map(boxOf));
    return Object.fromEntries(
      ids.map((id, i) => [id, [Math.round(boxes[i]!.x), Math.round(boxes[i]!.y)]]),
    );
  };
  /** Drags from the point and holds. */
  const dragBy = async (from: { x: number; y: number }, x: number, y: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + x, from.y + y, { steps: 10 });
  };
  await at('order').click({ trial: true });
  const before = await places();
  const moved = (by: number, ...ids: string[]) =>
    Object.fromEntries(
      Object.entries(before).map(([id, [x, y]]) => [id, ids.includes(id) ? [x! + by, y] : [x, y]]),
    );

  // By the left border. The classes go along while the pointer is still down.
  const border = async () => {
    const box = await boxOf('phase');
    return { x: box.x + 1, y: box.y + box.height / 2 };
  };
  await dragBy(await border(), 60, 0);
  await expect.poll(places).toEqual(moved(60, 'order', 'line', 'phase'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(places).toEqual(before);
  await expect(undo).toHaveAttribute('aria-disabled', 'true');

  await dragBy(await border(), 60, 0);
  await page.mouse.up();
  await expect(undo).not.toHaveAttribute('aria-disabled', 'true');
  // f-flow may align the end with another element, so all have only gone equally far.
  const after = await places();
  const way = (id: string) => [after[id]![0]! - before[id]![0]!, after[id]![1]! - before[id]![1]!];
  expect(Math.abs(way('phase')[0]! - 60)).toBeLessThanOrEqual(20);
  for (const id of ['order', 'line']) expect(way(id)).toEqual(way('phase'));
  for (const id of ['other', 'why']) expect(way(id)).toEqual([0, 0]);
  await undo.click();
  await expect.poll(places).toEqual(before);

  const note = await boxOf('why');
  await dragBy({ x: note.x + 10, y: note.y + 10 }, 60, 0);
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await places())['why']![0]! - before['why']![0]! - 60))
    .toBeLessThanOrEqual(20);
  await undo.click();
  await expect.poll(places).toEqual(before);

  // Out of the frame, which grows and keeps the class.
  const width = (await boxOf('phase')).width;
  const line = await boxOf('line');
  await dragBy({ x: line.x + line.width / 2, y: line.y + 10 }, 100, 0);
  await page.mouse.up();
  await expect
    .poll(async () => Math.round((await boxOf('phase')).width - width))
    .toBeGreaterThan(70);
});
