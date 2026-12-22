// The proportions of the top bar and the tabs, which jsdom cannot measure, and the narrow bar.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');
const NAME = 'a-diagram-with-a-name-that-is-far-too-long-for-its-tab.uml.yaml';
const ACTIONS = ['new', 'open', 'save', 'save-as'];

const style = (locator: Locator, property: string, pseudo?: string) =>
  locator.evaluate((element, [name, of]) => getComputedStyle(element, of).getPropertyValue(name!), [
    property,
    pseudo,
  ] as const);

const button = (page: Page, id: string) => page.locator(`hx-app-toolbar [data-file="${id}"]`);

async function open(page: Page): Promise<void> {
  await openFile(page, NAME, await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveCount(1);
}

test('the top bar and the tabs have their sizes', async ({ page }) => {
  await open(page);

  expect((await page.locator('hx-app-toolbar').boundingBox())!.height).toBe(52);
  const brand = page.locator('.brand span');
  expect(await style(brand, 'font-size')).toBe('15px');
  expect(await style(brand, 'font-weight')).toBe('700');

  for (const id of ACTIONS) {
    const target = button(page, id);
    expect((await target.boundingBox())!.height, id).toBe(32);
    expect(await style(target, 'font-size'), id).toBe('13px');
    expect(await style(target, 'font-weight'), id).toBe('500');
    expect(await style(target, 'padding-left'), id).toBe('10px');
    expect(await style(target, 'padding-right'), id).toBe('10px');
    expect(await style(target, 'column-gap'), id).toBe('6px');
    expect((await target.locator('cx-icon').boundingBox())!.width, id).toBe(18);
  }

  // The icon is muted, and takes the color of the text under the pointer.
  const icon = button(page, 'open').locator('cx-icon');
  await page.mouse.move(0, 700);
  const text = await style(button(page, 'open'), 'color');
  expect(await style(icon, 'color')).not.toBe(text);
  await button(page, 'open').hover();
  expect(await style(icon, 'color')).toBe(text);

  const tab = page.locator('cx-document-tabs [role=tab]');
  const box = (await tab.boundingBox())!;
  expect(box.height).toBe(32);
  expect(box.width).toBeLessThanOrEqual(240);
  expect(await style(tab, 'font-size')).toBe('13px');
  expect(await style(tab, 'box-shadow')).toContain('0px 2px 0px 0px inset');
  const close = (await tab.locator('.hx-tab-bar-close').boundingBox())!;
  expect([close.width, close.height]).toEqual([24, 24]);
  expect((await page.locator('[data-action=export]').boundingBox())!.height).toBe(32);
});

test('the dot of unsaved changes is amber and leaves the width of the tab', async ({ page }) => {
  await open(page);
  const tab = page.locator('cx-document-tabs [role=tab]');
  const width = (await tab.boundingBox())!.width;

  await page.locator('[data-action="add-class"]').click();

  const dot = tab.locator('.hx-tab-bar-modified');
  await expect(dot).toBeVisible();
  expect(await dot.boundingBox()).toMatchObject({ width: 8, height: 8 });
  expect(await style(dot, 'background-color')).toBe('rgb(180, 83, 9)');
  expect((await tab.boundingBox())!.width).toBe(width);
  await tab.hover();
  await expect(dot).toBeHidden();
  await expect(tab.locator('.hx-tab-bar-close')).toBeVisible();
  expect((await tab.boundingBox())!.width).toBe(width);
});

test('a narrow window hides labels step by step and keeps every button', async ({ page }) => {
  await open(page);
  const shown = async () => {
    const widths = await Promise.all(
      ACTIONS.map(async (id) => (await button(page, id).locator('.cx-label').boundingBox())!.width),
    );
    return ACTIONS.filter((_, at) => widths[at]! > 1);
  };

  for (const [width, labels] of [
    [1280, ACTIONS],
    [999, ['open', 'save']],
    [799, []],
    [360, []],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    expect(await shown(), `${width}`).toEqual(labels);
    for (const id of ACTIONS) {
      // Also checks that the button is not covered, after scrolling to it if need be.
      await button(page, id).click({ trial: true });
      expect((await button(page, id).boundingBox())!.height).toBe(32);
    }
    await page.getByRole('combobox', { name: 'Theme' }).click({ trial: true });
  }
  await expect(page.getByRole('button', { name: 'Save as…' })).toHaveAttribute('title', /Save as/);
  await expect(page.getByRole('button', { name: 'New…' })).toHaveAttribute('title', 'New');
});
