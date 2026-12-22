// Members typed one after the other directly at a new class.

import { expect, test } from './fixtures';

test('adds two attributes and a method to a new class without the mouse in between', async ({
  page,
}) => {
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: /Empty/ }).first().click();
  const canvas = page.locator('cx-class-canvas');
  await canvas.getByRole('button', { name: 'Add class' }).click();

  const card = canvas.locator('.class-card');
  const bar = canvas.getByRole('group', { name: 'Add to Class' });
  await expect(bar).toBeVisible();
  const size = await card.boundingBox();
  await bar.getByRole('button', { name: 'Attribute' }).click();

  const attribute = canvas.getByRole('textbox', { name: 'New attribute' });
  await expect(attribute).toBeFocused();
  await page.keyboard.type('id: string');
  await page.keyboard.press('Enter');
  await expect(attribute).toBeFocused();
  await page.keyboard.type('total: Money');
  await page.keyboard.press('Enter');
  // A line with parentheses is a method; the next field follows there.
  await page.keyboard.type('pay(amount: Money): void');
  await page.keyboard.press('Enter');
  await expect(canvas.getByRole('textbox', { name: 'New method' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(canvas.locator('textarea')).toHaveCount(0);
  await expect(card.locator('.attributes li')).toHaveText([/id: string/, /total: Money/]);
  await expect(card.locator('.methods li')).toHaveText(/pay\(amount: Money\): void/);
  expect((await card.boundingBox())!.width).toBeGreaterThanOrEqual(size!.width);

  // The keys, and the bar by keyboard.
  await page.keyboard.press('m');
  await expect(canvas.getByRole('textbox', { name: 'New method' })).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(bar.getByRole('button', { name: 'Attribute' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(attribute).toBeFocused();
});
