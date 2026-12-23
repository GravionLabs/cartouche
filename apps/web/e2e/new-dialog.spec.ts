// The dialog of New with all samples, at 1280×800: it fits, and the keyboard reaches all of it.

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

  // The arrow keys change the kind. The dialog keeps its size, and Tab reaches every start of the
  // kind, scrolled into view; Cancel stays where it is.
  const radios = await dialog.getByRole('radio').all();
  expect(radios.length).toBeGreaterThan(1);
  for (const radio of radios) {
    await expect(radio).toBeFocused();
    await expect(radio).toBeChecked();
    expect(await dialog.boundingBox()).toEqual(box);
    // Only then are the buttons those of this kind.
    const label = (await radio.locator('xpath=..').innerText()).trim();
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(label, { ignoreCase: true });
    const buttons = await dialog.getByRole('button').all();
    for (const button of buttons) {
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await expect(button).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
    }
    await radio.focus();
    await page.keyboard.press('ArrowDown');
  }

  await dialog.getByRole('radio', { name: 'sequence diagram' }).check();
  await dialog.getByRole('button', { name: /^Checkout A customer/ }).press('Enter');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveText(/Checkout/);

  // The next one starts with the kind of the last document.
  await page.locator('[data-file=new]').first().click();
  await expect(dialog.getByRole('radio', { name: 'sequence diagram' })).toBeFocused();
});

test('in a narrow window the kinds are a select field', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.locator('.empty [data-file=new]').click();
  const dialog = page.locator('cx-new-dialog dialog');
  const kinds = dialog.getByRole('combobox', { name: 'Kind of diagram' });

  await expect(kinds).toBeFocused();
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await kinds.selectOption('State diagram');
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Empty state diagram' }).click();
  await expect(page.locator('cx-state-canvas')).toBeVisible();
});

test('Escape closes the dialog of New', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  await expect(page.locator('cx-new-dialog dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
});
