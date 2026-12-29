// The frame around the editor, which jsdom cannot lay out: the activity bar, the sidebar, the
// right panel with its rail and the status bar.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');

test.use({ sidebar: true });

test('the splitter resizes the sidebar by pointer and keyboard, and a reload keeps it', async ({
  page,
}) => {
  const sidebar = page.locator('.hx-app-shell-sidebar');
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  const splitter = page.getByRole('separator', { name: 'Resize sidebar' });
  const width = async () => (await sidebar.boundingBox())!.width;

  await expect.poll(width).toBe(260);
  const box = (await splitter.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + 100);
  await page.mouse.up();
  await expect.poll(width).toBe(320);
  await splitter.press('ArrowLeft');
  await expect.poll(width).toBe(304);

  await page.reload();
  await expect(sidebar).toBeVisible();
  await expect.poll(width).toBe(304);
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(sidebar).toBeHidden();
});

test('the panels of the frame are all the panel gap apart', async ({ page }) => {
  const panels = [
    '.activity',
    '.hx-app-shell-sidebar',
    '.hx-app-shell-content',
    '.hx-app-shell-panel',
    '[slot=activity-end]',
  ];
  const gap = await page
    .locator('.hx-app-shell-body')
    .evaluate((body) => parseFloat(getComputedStyle(body).getPropertyValue('--hx-panel-gap')));
  expect(gap).toBe(4);
  for (const panel of panels) await expect(page.locator(panel)).toBeVisible();

  const boxes = await Promise.all(
    panels.map(async (panel) => (await page.locator(panel).boundingBox())!),
  );
  for (let i = 1; i < boxes.length; i++) {
    const between = boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.width);
    expect(
      Math.abs(between - gap),
      `${panels[i - 1]} to ${panels[i]}: ${between}`,
    ).toBeLessThanOrEqual(1);
  }
});

test('both splitters are grabbed 3 px beside their gap, take keys and are remembered', async ({
  page,
}) => {
  const splitters = [
    // `wider` is the direction of the pointer and the arrow that widens.
    { name: 'Resize sidebar', panel: '.hx-app-shell-sidebar', wider: 1, key: 'ArrowRight' },
    { name: 'Resize inspector', panel: '.hx-app-shell-panel', wider: -1, key: 'ArrowLeft' },
  ];
  for (const { name, panel, wider, key } of splitters) {
    const splitter = page.getByRole('separator', { name });
    const width = async () => (await page.locator(panel).boundingBox())?.width;
    await expect(splitter).toBeVisible();
    let expected = (await width())!;

    for (const side of ['left', 'right']) {
      const box = (await splitter.boundingBox())!;
      const x = side === 'left' ? box.x - 3 : box.x + box.width + 3;
      await page.mouse.move(x, box.y + 100);
      await page.mouse.down();
      await page.mouse.move(x + 20 * wider, box.y + 100);
      await page.mouse.up();
      expected += 20;
      await expect.poll(width, `${name}, grabbed on the ${side}`).toBe(expected);
    }

    await splitter.press(key);
    expected += 16;
    await expect.poll(width).toBe(expected);
    await page.reload();
    await expect.poll(width).toBe(expected);
  }
});

test('the buttons of the status bar are targets of at least 24 by 24 px', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const buttons = page.locator('hx-status-zoom button');
  await expect(buttons).toHaveCount(3);
  const bar = (await page.locator('.hx-status-bar').boundingBox())!;

  for (const button of await buttons.all()) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(box.y).toBeGreaterThanOrEqual(bar.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
  }
});

test('a narrow window starts without the sidebar and lays it over the editor', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  const sidebar = page.locator('.hx-app-shell-sidebar');
  const content = page.locator('.hx-app-shell-content');
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  await expect(sidebar).toBeHidden();
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveCount(1);
  const before = (await content.boundingBox())!;

  await toggle.click();

  await expect(sidebar).toBeVisible();
  expect(await content.boundingBox()).toEqual(before);
  const box = (await sidebar.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  // Its splitter lies at its edge, inside the window.
  const splitter = (await page.getByRole('separator', { name: 'Resize sidebar' }).boundingBox())!;
  expect(splitter.x).toBeCloseTo(box.x + box.width, 0);
  expect(splitter.width).toBe(4);
  expect(splitter.x + splitter.width).toBeLessThanOrEqual(320);
  // It lies over the toolbar of the canvas too, and the bar above stays in reach.
  await sidebar.locator('[data-open-document]').click({ trial: true });
  await page.locator('hx-app-toolbar [data-file=new]').click({ trial: true });
  await sidebar.locator('[data-open-document]').click();
  await expect(sidebar).toBeHidden();
});

test('the command palette opens with its button and keys, and runs a command', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const button = page.getByRole('button', { name: 'Command palette' });
  const toggle = page.getByRole('button', { name: 'Diagrams', exact: true });
  const top = (await toggle.boundingBox())!;
  const bottom = (await button.boundingBox())!;
  const bar = (await page.locator('.activity').boundingBox())!;
  // Below the views, at the bottom of the bar.
  expect(bottom.y).toBeGreaterThan(top.y + top.height);
  expect(bar.y + bar.height - (bottom.y + bottom.height)).toBeLessThan(10);

  const name = page.locator('cx-diagram-details input').first();
  await name.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(name).toBeFocused();

  await button.click();
  await expect(palette.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('keyboard short');
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(shortcuts).toBeVisible();
  // Not while a dialog is open.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('Escape');
  await expect(shortcuts).toBeHidden();
  await expect(palette).toBeHidden();
});

test('the rail opens and closes the inspector, whose width and state a reload keeps', async ({
  page,
}) => {
  const panel = page.locator('.hx-app-shell-panel');
  const rail = page.locator('[slot=activity-end]').getByRole('button', { name: 'Inspector' });
  const splitter = page.getByRole('separator', { name: 'Resize inspector' });
  // There is no box until the page is drawn again after a reload.
  const width = async () => (await panel.boundingBox())?.width;

  await expect.poll(width).toBe(320);
  await expect(panel).toContainText('Nothing is selected.');
  await splitter.press('ArrowLeft');
  await expect.poll(width).toBeGreaterThan(320);
  const wider = await width();

  await page.reload();
  await expect.poll(width).toBe(wider);
  await rail.click();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(rail).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toBeHidden();
  await rail.click();
  await expect.poll(width).toBe(wider);
});

test('a field of the docked inspector commits before the selection changes, and Delete in it deletes no element', async ({
  page,
}) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const cards = page.locator('cx-class-canvas .class-card');
  await expect(cards).not.toHaveCount(0);
  const count = await cards.count();
  const panel = page.getByRole('complementary', { name: 'Inspector' });
  const name = panel.locator('input[name=name]');
  const names = page.locator('cx-class-canvas .class-card .name');

  await names.first().click();
  await name.fill('Renamed');
  await name.press('Home');
  await name.press('Delete');
  await name.press('Backspace');
  await expect(cards).toHaveCount(count);
  await expect(name).toHaveValue('enamed');

  await names.nth(1).click();
  await expect(names.filter({ hasText: 'enamed' })).toHaveCount(1);

  // And before saving.
  await name.fill('Saved');
  const download = page.waitForEvent('download');
  await name.press('ControlOrMeta+s');
  const saved = await readFile(await (await download).path(), 'utf8');
  expect(saved).toContain('name: Saved');
});

test('below 800 px the inspector floats over the canvas, without panel or rail', async ({
  page,
}) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  await page.locator('cx-class-canvas .class-card .name').first().click();
  await expect(page.locator('.hx-app-shell-panel cx-inspector-frame')).toBeVisible();

  await page.setViewportSize({ width: 799, height: 700 });

  await expect(page.locator('.editor .inspector cx-inspector-frame')).toBeVisible();
  await expect(page.locator('cx-inspector-panel, [slot=activity-end]')).toHaveCount(0);
});

test('a walkthrough opens the closed inspector', async ({ page }) => {
  const sequence = join(import.meta.dirname, '../../../samples/sign-in.uml.yaml');
  const panel = page.locator('.hx-app-shell-panel');
  await openFile(page, 'sign-in.uml.yaml', await readFile(sequence, 'utf8'));
  await page.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect(panel).toBeHidden();

  await page.locator('[data-action="walkthrough"]').click();

  await expect(panel.locator('cx-walkthrough-panel')).toBeVisible();
});

test('a walkthrough switches from the source to the inspector', async ({ page }) => {
  const sequence = join(import.meta.dirname, '../../../samples/sign-in.uml.yaml');
  const panel = page.locator('.hx-app-shell-panel');
  await openFile(page, 'sign-in.uml.yaml', await readFile(sequence, 'utf8'));
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(panel.locator('.cm-content')).toBeVisible();

  await page.locator('[data-action="walkthrough"]').click();

  await expect(panel.locator('cx-walkthrough-panel')).toBeVisible();
  await expect(panel.locator('cx-source-panel')).toBeHidden();
});

test('the rail switches by keyboard, and unapplied text of the source stays', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const inspector = page.getByRole('button', { name: 'Inspector', exact: true });
  const source = page.getByRole('button', { name: 'Source', exact: true });
  const text = page.locator('cx-source-panel .cm-content');
  const status = page.locator('cx-source-panel .status');

  await inspector.focus();
  await page.keyboard.press('ArrowDown');
  await expect(source).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(source).toHaveAttribute('aria-pressed', 'true');
  await expect(inspector).toHaveAttribute('aria-pressed', 'false');

  const line = text.locator('.cm-line', { hasText: /^name:/ });
  await line.click();
  await page.keyboard.press('End');
  await page.keyboard.type(': not YAML');
  await expect(status).toHaveAttribute('data-kind', 'error');

  await inspector.click();
  await expect(text).toBeHidden();
  await expect(page.locator('cx-inspector-panel')).toBeVisible();
  await source.click();

  await expect(line).toContainText(': not YAML');
  await expect(status).toHaveAttribute('data-kind', 'error');

  // The other one, then the same: the panel closes.
  await source.click();
  await expect(page.locator('.hx-app-shell-panel')).toBeHidden();
});

test('the settings tab changes the theme and the grid at once, and a reload keeps them', async ({
  page,
}) => {
  await openFile(page, 'orders.uml.yaml', await readFile(SAMPLE, 'utf8'));
  const tabs = page.locator('cx-document-tabs [role=tab]');
  const view = page.locator('hx-settings-view');
  const cards = page.locator('cx-class-canvas .class-card');
  await expect(cards).not.toHaveCount(0);
  const count = await cards.count();
  await page.locator('cx-class-canvas .class-card .name').first().click();

  await page.keyboard.press('ControlOrMeta+,');
  await expect(view).toBeVisible();
  await page.keyboard.press('ControlOrMeta+,');
  await expect(tabs).toHaveText(['orders.uml.yaml', 'Settings']);
  // Styled as a tree, not as the list it is made of.
  await expect(view.getByRole('treeitem', { name: 'Editor' })).toHaveCSS('list-style-type', 'none');
  // The selected class of the hidden diagram stays.
  await page.keyboard.press('Delete');

  await view.getByRole('combobox', { name: 'Theme' }).click();
  await page.getByRole('option', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveClass(/app-dark/);
  await expect(page.getByRole('button', { name: 'Theme: Dark theme' })).toBeVisible();

  await view.getByRole('treeitem', { name: 'Editor' }).click();
  const shown = view.getByRole('switch', { name: 'Show grid' });
  await expect(shown).toBeChecked();
  await shown.click();
  await expect(shown).not.toBeChecked();
  await view.getByRole('combobox', { name: 'Grid size' }).click();
  await page.getByRole('option', { name: 'Wide' }).click();

  await tabs.filter({ hasText: 'orders' }).click();
  await expect(cards).toHaveCount(count);
  await expect(view).toHaveCount(0);
  await expect(page.locator('[data-action=grid]')).toHaveAttribute('aria-label', /Grid: hidden/);

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/app-dark/);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await view.getByRole('treeitem', { name: 'Editor' }).click();
  await expect(shown).not.toBeChecked();
  await expect(view.getByRole('combobox', { name: 'Grid size' })).toContainText('Wide');

  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(view).toHaveCount(0);
});
