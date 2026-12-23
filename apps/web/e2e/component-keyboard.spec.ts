// A component diagram drawn with the keyboard alone.

import { expect, test } from './fixtures';

test('draw a component diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-component-canvas');
  const elements = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const relations = canvas.locator('.f-connection[aria-label*=" from "]');

  await page.locator('[data-file="new"]').first().press('Enter');
  await page.getByRole('button', { name: 'Empty component diagram' }).press('Enter');
  await canvas.getByRole('button', { name: 'Add component' }).press('Enter');
  await expect(elements).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Web');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Web');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Orders');
  await page.keyboard.press('Enter');
  await expect(elements).toHaveCount(2);

  await page.locator('[data-action="add-package"]').press('Enter');
  await page.locator('[data-action="add-interface"]').press('Enter');
  await expect(elements).toHaveCount(4);

  // From the interface, which is selected, up to a component.
  await page.locator('f-flow').focus();
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('body > [aria-live]')).toContainText(['Component Orders, target']);
  await page.keyboard.press('Enter');
  const choice = page.locator('cx-relation-choice dialog');
  await expect(choice.locator('.kind').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(relations).toHaveAttribute('aria-label', 'Requires from Orders to Interface');
  await expect(said).toHaveText('Requires from Orders to Interface added');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 1 package, 2 components and 1 interface');
  await expect(elements).toHaveCount(8);
  await expect(relations).toHaveCount(2);
});
