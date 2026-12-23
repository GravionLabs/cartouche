// A use case diagram drawn with the keyboard alone.

import { expect, test, newDiagramByKeyboard } from './fixtures';

test('draw a use case diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  const nodes = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const relations = canvas.locator('.f-connection[aria-label*=" from "]');

  await newDiagramByKeyboard(page, 'Use case diagram');
  await canvas.getByRole('button', { name: 'Add use case' }).press('Enter');
  await expect(nodes).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Order');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Order');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Pay');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Pay');
  await expect(nodes).toHaveCount(2);

  // From the new use case, which is selected, to the first one.
  await page.keyboard.press('c');
  await expect(page.locator('body > [aria-live]')).toContainText([
    'Use case Order, 1 warning, target',
  ]);
  await page.keyboard.press('Enter');
  const choice = page.locator('cx-relation-choice dialog');
  await expect(choice.locator('.kind').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Extend from Pay to Order added');
  await expect(relations).toHaveCount(1);

  await page.locator('[data-action="add-actor"]').press('Enter');
  await page.locator('[data-action="add-system"]').press('Enter');
  await expect(nodes).toHaveCount(3);
  await expect(canvas.locator('.f-group')).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 1 system, 1 actor and 2 use cases');
  await expect(nodes).toHaveCount(6);
  await expect(relations).toHaveCount(2);
});
