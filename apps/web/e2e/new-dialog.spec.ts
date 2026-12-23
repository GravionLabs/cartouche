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

  // Every button is reached with Tab, in order, and scrolled into view; Cancel stays where it is.
  const buttons = await dialog.getByRole('button').all();
  await buttons[0]!.focus();
  for (const button of buttons) {
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(cancel).toBeInViewport({ ratio: 1 });
    if (button !== buttons.at(-1)) await page.keyboard.press('Tab');
  }

  const checkout = dialog.getByRole('button', { name: /^Checkout A customer/ });
  await checkout.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveText(/Checkout/);
});

test('Escape closes the dialog of New', async ({ page, appUrl }) => {
  await page.goto(appUrl);
  await page.locator('.empty [data-file=new]').click();
  await expect(page.locator('cx-new-dialog dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('cx-new-dialog')).toHaveCount(0);
});
