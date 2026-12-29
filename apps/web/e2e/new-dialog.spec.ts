// The dialog of New at 1280×800: it fits, keeps its size, and the keyboard reaches all of it.

import { expect, test } from './fixtures';

test.use({ viewport: { width: 1280, height: 800 } });

test('the dialog of New fits the window and is used with the keyboard', async ({
  page,
  appUrl,
}) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const cancel = dialog.getByRole('button', { name: 'Cancel' });

  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await expect(dialog.getByRole('heading', { name: 'New diagram' })).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });

  // The focus starts on the chosen kind; the arrows change it, and the dialog stays as large.
  const kinds = dialog.getByRole('tab');
  await expect(kinds.first()).toBeFocused();
  for (let at = 1; at < (await kinds.count()); at++) {
    await page.keyboard.press('ArrowDown');
    await expect(kinds.nth(at)).toBeFocused();
    await expect(kinds.nth(at)).toHaveAttribute('aria-selected', 'true');
    expect(await dialog.boundingBox()).toEqual(box);
    await expect(cancel).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press('Home');
  // Tab follows the chosen kind, which the dialog renders after the key.
  await expect(kinds.first()).toHaveAttribute('aria-selected', 'true');

  // Tab goes to the right side: every button there is reached, in order, and scrolled into view.
  const buttons = await dialog.getByRole('button').all();
  for (const button of buttons) {
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(cancel).toBeInViewport({ ratio: 1 });
  }

  await kinds.filter({ hasText: 'Sequence diagram' }).click();
  const checkout = dialog.getByRole('button', { name: /^Checkout A customer/ });
  await checkout.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveText(/Checkout/);

  // The next time, the dialog opens with the kind of that document.
  await page.locator('hx-app-toolbar [data-file=new]').click();
  await expect(kinds.filter({ hasText: 'Sequence diagram' })).toBeFocused();
});

test('the heading of the chosen kind is level with the title', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const title = dialog.getByRole('heading', { name: 'New diagram' });

  for (const kind of await dialog.getByRole('tab').all()) {
    await kind.click();
    const heading = dialog.getByRole('tabpanel').getByRole('heading', { level: 3 });
    await expect(heading).toHaveText((await kind.innerText()).trim());
    const left = (await title.boundingBox())!;
    const right = (await heading.boundingBox())!;
    expect(right.y).toBeCloseTo(left.y, 0);
    expect(right.height).toBeCloseTo(left.height, 0);
  }
  // The list stays below the title and starts in line with it.
  const above = (await title.boundingBox())!;
  const first = (await dialog.getByRole('tab').first().boundingBox())!;
  expect(first.y).toBeGreaterThanOrEqual(above.y + above.height);
  expect(first.x).toBeCloseTo(above.x, 0);
});

test('the dialog of New uses the height of the window', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const panel = dialog.getByRole('tabpanel');

  expect((await dialog.boundingBox())!.height).toBeCloseTo(800 - 32, 0);
  await dialog.getByRole('tab', { name: 'State diagram' }).click();
  // "Empty" and five samples, all in view without scrolling.
  const tiles = panel.getByRole('button');
  await expect(tiles).toHaveCount(6);
  for (const tile of await tiles.all()) await expect(tile).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0);
});

test('only the right side of the dialog of New scrolls', async ({ page, appUrl }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const panel = dialog.getByRole('tabpanel');
  await expect(panel).toBeVisible();

  const scrolls = (element: Element) => element.scrollHeight > element.clientHeight;
  expect(await panel.evaluate(scrolls)).toBe(true);
  expect(await dialog.evaluate(scrolls)).toBe(false);
  expect(await dialog.getByRole('tablist').evaluate(scrolls)).toBe(false);
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeCloseTo(16, 0);
  expect(box.height).toBeCloseTo(480 - 32, 0);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
});

test('a narrow window has a select field instead of the list of kinds', async ({
  page,
  appUrl,
}) => {
  await page.setViewportSize({ width: 400, height: 700 });
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const kind = dialog.getByRole('combobox', { name: 'Kind' });

  await expect(kind).toBeFocused();
  await expect(dialog.getByRole('tab')).toHaveCount(0);
  await kind.selectOption({ label: 'State diagram' });
  await expect(dialog.getByRole('button', { name: 'Empty state diagram' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
  const above = (await kind.boundingBox())!;
  const empty = (await dialog.getByRole('button', { name: /^Empty/ }).boundingBox())!;
  expect(above.y + above.height).toBeLessThanOrEqual(empty.y);

  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(dialog.getByRole('tab', { name: 'State diagram' })).toBeFocused();
});

test('each sample has a picture that the browser can show', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');

  for (const kind of await dialog.getByRole('tab').all()) {
    await kind.click();
    const id = await kind.getAttribute('data-kind');
    await expect(dialog.locator(`[role=tabpanel][data-kind="${id}"]`)).toBeVisible();
    // The kind of use case diagrams has no samples.
    await expect(dialog.locator('[data-start=sample]:not(:has(img))')).toHaveCount(0);
    const pictures = dialog.locator('[data-start=sample] img');
    for (const picture of await pictures.all()) {
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
    }
  }
});

test('Escape closes the dialog of New', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  await expect(page.locator('cx-new-dialog dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
});

test('the start page scrolls in a low window and fits 320 px', async ({ page, appUrl }) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await page.goto(appUrl);
  const start = page.locator('.empty');
  await expect(start.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await start.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  expect(await start.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

  // The first and the last control can both be scrolled to.
  const samples = start.locator('[data-sample]');
  for (const control of [start.locator('[data-file=new]'), samples.last()]) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await samples.last().click();
  await expect(page.locator('cx-document-tabs [role=tab]')).toHaveCount(1);
  await expect(page.locator('cx-document-tabs .hx-tab-bar-modified')).toBeAttached();
});
