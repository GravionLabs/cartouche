// The toolbar over the canvas, measured in a wide and a narrow window: its buttons, its frame, that
// it wraps and stays inside the canvas, and that the minimap has the same frame.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

const styles = (locator: Locator, names: readonly string[]) =>
  locator.evaluate(
    (element, wanted) => wanted.map((name) => getComputedStyle(element).getPropertyValue(name)),
    names,
  );

const FRAME = ['border-top-left-radius', 'border-top-width', 'border-top-color', 'box-shadow'];

for (const { width, rows } of [
  { width: 1280, rows: 'one row' },
  { width: 420, rows: 'several rows' },
]) {
  test(`the toolbar has ${rows} inside the canvas of a window ${width} px wide`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openFile(page, 'order-domain.uml.yaml', await readFile(SAMPLE, 'utf8'));
    const toolbar = page.locator('cx-editor-toolbar');
    // The menus come in a chunk of their own.
    await expect(toolbar.locator('[data-action="problems"]')).toBeVisible();

    const canvas = (await page.locator('cx-class-canvas cx-canvas').boundingBox())!;
    const bar = (await toolbar.boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(canvas.x);
    expect(bar.x + bar.width).toBeLessThanOrEqual(canvas.x + canvas.width);
    expect(bar.y + bar.height).toBeLessThanOrEqual(canvas.y + canvas.height);
    expect(bar.x + bar.width / 2).toBeCloseTo(canvas.x + canvas.width / 2, 0);

    const buttons = await toolbar
      .locator('button.tool:not([data-action="problems"])')
      .evaluateAll((all) =>
        all.map((button) => button.getBoundingClientRect().toJSON() as DOMRect),
      );
    expect(buttons.length).toBeGreaterThan(8);
    for (const button of buttons) {
      expect([button.width, button.height]).toEqual([34, 34]);
    }
    const tops = new Set(buttons.map((button) => Math.round(button.y)));
    if (rows === 'one row') expect(tops.size).toBe(1);
    else expect(tops.size).toBeGreaterThan(1);
    // 4 px of padding inside a border of 1 px, above the first row.
    expect(Math.min(...buttons.map((button) => button.y)) - bar.y).toBeCloseTo(5, 0);

    const undo = (await toolbar.locator('[data-action="undo"]').boundingBox())!;
    const redo = (await toolbar.locator('[data-action="redo"]').boundingBox())!;
    expect(redo.x - undo.x - undo.width).toBeCloseTo(2, 1);
    expect((await toolbar.locator('.divider').first().boundingBox())!.height).toBe(18);
    expect(await styles(toolbar, ['padding-top', 'column-gap', ...FRAME.slice(0, 2)])).toEqual([
      '4px',
      '2px',
      '12px',
      '1px',
    ]);
    expect((await styles(toolbar, ['box-shadow']))[0]).not.toBe('none');
  });
}

test('the minimap has the frame of the toolbar, and a button that is on stands out', async ({
  page,
}) => {
  await openFile(page, 'order-domain.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const toolbar = page.locator('cx-editor-toolbar');
  const grid = toolbar.locator('[data-action="grid"]');
  await expect(grid).toBeVisible();
  expect(await styles(page.locator('cx-class-canvas f-minimap'), FRAME)).toEqual(
    await styles(toolbar, FRAME),
  );

  const look = () => styles(grid, ['color', 'background-color']);
  const zoom = await styles(toolbar.locator('[data-action="zoom-in"]'), [
    'color',
    'background-color',
  ]);
  expect(await look()).not.toEqual(zoom);
  // Undo is not available before the first change.
  expect(await styles(toolbar.locator('[data-action="undo"]'), ['opacity'])).toEqual(['0.3']);
});
