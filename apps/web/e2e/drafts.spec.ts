// Unsaved diagrams are open again after the page is loaded anew, and stay with their window.

import { expect, test } from './fixtures';

test('a changed diagram is open again after a reload, and only in one window', async ({
  page,
  context,
  appUrl,
}) => {
  // The browser asks before a page with unsaved changes is left.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty class diagram' }).click();
  await page.locator('cx-class-canvas').getByRole('button', { name: 'Add class' }).click();
  const classes = page.locator('cx-class-canvas .f-node');
  await expect(classes).toHaveCount(1);
  const drafts = () =>
    page.evaluate(
      () => Object.keys(localStorage).filter((key) => key.startsWith('cartouche-draft:')).length,
    );
  await expect.poll(drafts).toBe(1);

  const second = await context.newPage();
  await second.goto(appUrl);
  await expect(second.getByText('No document is open.')).toBeVisible();
  await expect(second.getByRole('tab')).toHaveCount(0);

  await second.close();
  await page.reload();

  await expect(page.getByRole('tab')).toHaveText(/Untitled/);
  await expect(classes).toHaveCount(1);
  await expect(page.locator('app-notice-toasts [role="status"]')).toContainText(
    '1 unsaved diagram was reopened',
  );

  // The window is closed: the next one takes its diagram over.
  await page.close({ runBeforeUnload: false });
  const third = await context.newPage();
  await third.goto(appUrl);
  await expect(third.getByRole('tab')).toHaveText(/Untitled/);
});
