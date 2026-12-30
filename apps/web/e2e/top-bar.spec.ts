// The proportions of the top bar and the tabs, which jsdom cannot measure, and the narrow bar.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

// The app as it starts: with the sidebar docked where the window is wide enough.
test.use({ sidebar: true });
const NAME = 'a-diagram-with-a-name-that-is-far-too-long-for-its-tab.uml.yaml';
const ACTIONS = ['new', 'open', 'import', 'save', 'save-as'];
/** In the order of the bar; the diagram of `open` has no walkthrough. */
const BAR = [
  '[data-file=new]',
  '[data-file=open]',
  '[data-file=import]',
  '[data-file=save]',
  '[data-file=save-as]',
  '[data-action=export]',
  'app-theme-menu > button',
];

const style = (locator: Locator, property: string, pseudo?: string) =>
  locator.evaluate((element, [name, of]) => getComputedStyle(element, of).getPropertyValue(name!), [
    property,
    pseudo,
  ] as const);

const button = (page: Page, id: string) => page.locator(`hx-app-toolbar [data-file="${id}"]`);

/** The buttons fade into their hover color; with reduced motion they have it at once. */
const withoutFading = (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' });

async function open(page: Page): Promise<void> {
  await openFile(page, NAME, await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveCount(1);
}

test('the top bar and the tabs have their sizes', async ({ page }) => {
  await withoutFading(page);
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
    // The first: the button of a menu has its arrow behind the label.
    expect((await target.locator('cx-icon').first().boundingBox())!.width, id).toBe(18);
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
  // Helix 23.22 renders the close button in a cell beside the tab, so it is not inside the tab.
  const close = (await page.locator('cx-document-tabs .hx-tab-bar-close').first().boundingBox())!;
  expect([close.width, close.height]).toEqual([24, 24]);
  expect((await page.locator('[data-action=export]').boundingBox())!.height).toBe(32);
});

test('Import opens a Mermaid file as a new diagram in a tab', async ({ page }) => {
  await button(page, 'import').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: /^Mermaid/ }).click();
  await (
    await chooser
  ).setFiles({
    name: 'shop.mmd',
    mimeType: 'text/plain',
    buffer: Buffer.from('classDiagram\n  class Order\n'),
  });

  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveText(/shop/);
  await expect(page.locator('cx-class-canvas')).toBeVisible();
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
  await expect(page.locator('cx-document-tabs .hx-tab-bar-close').first()).toBeVisible();
  expect((await tab.boundingBox())!.width).toBe(width);
});

test('the bar has the actions on the document from left to right, also by keyboard', async ({
  page,
}) => {
  await open(page);
  const boxes = [];
  for (const selector of BAR) {
    boxes.push((await page.locator(`hx-app-toolbar ${selector}`).boundingBox())!);
  }
  expect(boxes.map((box) => box.x)).toEqual(boxes.map((box) => box.x).sort((a, b) => a - b));
  // The theme is at the right end; the rail has the source.
  expect(1280 - boxes.at(-1)!.x - boxes.at(-1)!.width).toBeLessThan(24);

  await page.locator(`hx-app-toolbar ${BAR[0]}`).focus();
  for (const selector of BAR.slice(1)) {
    await page.keyboard.press('Tab');
    await expect(page.locator(`hx-app-toolbar ${selector}`)).toBeFocused();
  }
});

/** A trial click only needs the middle of a control; the whole of it has to be in the window. */
async function expectInside(page: Page, width: number): Promise<void> {
  const controls = page.locator('hx-app-toolbar').locator('button');
  for (const control of await controls.all()) {
    const box = (await control.boundingBox())!;
    const name = `${width}: ${await control.evaluate((element) => element.outerHTML.slice(0, 80))}`;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(width);
    expect(box.width, name).toBeGreaterThanOrEqual(24);
  }
}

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
    [320, []],
  ] as const) {
    await page.setViewportSize({ width, height: 700 });
    expect(await shown(), `${width}`).toEqual(labels);
    for (const id of ACTIONS) {
      // Also checks that the button is not covered, after scrolling to it if need be.
      await button(page, id).click({ trial: true });
      expect((await button(page, id).boundingBox())!.height).toBe(32);
    }
    await page.getByRole('button', { name: /^Theme:/ }).click({ trial: true });
    await expectInside(page, width);
    // Below 600 px the theme and the view actions take a second row when there is no room left.
    const height = (await page.locator('hx-app-toolbar').boundingBox())!.height;
    if (width >= 400) expect(height, `${width}`).toBe(52);
    else expect(height, `${width}`).toBeLessThan(90);
  }
  await expect(page.getByRole('button', { name: 'Save as…' })).toHaveAttribute('title', /Save as/);
  await expect(page.getByRole('button', { name: 'New…' })).toHaveAttribute('title', 'New');
});

// So wide that its PNG is reduced, which a toast then says.
const WIDE = `kind: class-diagram
version: 1
name: Wide
classes:
  - id: left
    name: Left
    position:
      x: 0
      y: 0
  - id: right
    name: Right
    position:
      x: 40000
      y: 0
`;

/** Exports the PNG of {@link WIDE}, which raises the notice; gives its toast. */
async function raiseNotice(page: Page): Promise<Locator> {
  await openFile(page, NAME, WIDE);
  await page.locator('[data-action=export]').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download .*\.png$/ }).click();
  await download;
  const toast = page.locator('app-notice-toasts .hx-toast-item');
  await expect(toast).toBeVisible();
  return toast;
}

test('a toast stays while the pointer is on it, and goes after its time', async ({ page }) => {
  await page.clock.install();
  const toast = await raiseNotice(page);

  await toast.hover();
  await page.clock.runFor(30_000);
  await expect(toast).toBeVisible();

  await page.mouse.move(0, 300);
  await page.clock.runFor(8_000);
  await expect(toast).toBeHidden();
});

test('a narrow bar with an error keeps every button in reach, and a toast covers none', async ({
  page,
}) => {
  const toast = await raiseNotice(page);
  // Saving fails; the app logs why, which the fixture would take for an error of the page.
  await page.evaluate(() => {
    console.error = () => {};
    URL.createObjectURL = () => {
      throw new Error('no room');
    };
  });
  await button(page, 'save-as').click();
  await expect(page.locator('cx-document-messages .error')).toBeVisible();
  // The focus keeps the toast for as long as the widths take.
  const close = toast.getByRole('button', { name: 'Close' });
  await close.focus();

  for (const width of [1280, 1200, 1199, 1000, 999, 800, 799, 600, 599, 360, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expectInside(page, width);
    for (const id of ACTIONS) await button(page, id).click({ trial: true });
    await page.getByRole('button', { name: /^Theme:/ }).click({ trial: true });
    await page.getByRole('button', { name: 'Close error' }).click({ trial: true });
    await close.click({ trial: true });
    // Between the toolbar and the status bar, inside the window.
    const box = (await toast.boundingBox())!;
    const above = (await page.locator('hx-app-toolbar').boundingBox())!;
    const below = (await page.locator('hx-status-bar').boundingBox())!;
    expect(box.y, `${width}`).toBeGreaterThanOrEqual(above.y + above.height);
    expect(box.y + box.height, `${width}`).toBeLessThanOrEqual(below.y);
    expect(box.x, `${width}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
  }
});

test('the dialog of New looks the same from the bar and from the page', async ({ page }) => {
  await withoutFading(page);
  const looks = async () => {
    const dialog = page.locator('cx-new-dialog dialog');
    await expect(dialog).toBeVisible();
    await page.mouse.move(0, 0);
    const of = (locator: Locator) =>
      locator.evaluate((element) => {
        const computed = getComputedStyle(element);
        const { width, height } = element.getBoundingClientRect();
        return [
          width,
          height,
          ...['font-size', 'font-weight', 'padding', 'column-gap', 'color'].map((property) =>
            computed.getPropertyValue(property),
          ),
        ];
      });
    const result = [];
    for (const part of await dialog.locator('h2, h3, p, button').all()) result.push(await of(part));
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await cancel.hover();
    result.push([await style(cancel, 'background-color')]);
    await cancel.click();
    return result;
  };

  await page.locator('.empty [data-file=new]').click();
  const fromPage = await looks();
  await open(page);
  await button(page, 'new').click();
  expect(await looks()).toEqual(fromPage);
});
