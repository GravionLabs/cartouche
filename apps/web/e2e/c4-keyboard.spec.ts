// A C4 diagram drawn with the keyboard alone.

import { expect, test, newDiagramByKeyboard } from './fixtures';

test('draw a C4 diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-c4-canvas');
  const elements = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const text = canvas.getByRole('textbox', { name: 'Text' });
  const relations = canvas.locator('.f-connection[aria-label^="Relation from "]');

  await newDiagramByKeyboard(page, 'C4 diagram');
  // The type of the first element is chosen with its button.
  await page.locator('[data-action="add-person"]').press('Enter');
  await expect(elements).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Customer');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Customer');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Clerk');
  await page.keyboard.press('Enter');
  await expect(elements).toHaveCount(2);

  // From the new element, which is selected, back to the first.
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('body > [aria-live]')).toContainText(['Person Customer, target']);
  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.type('helps');
  await page.keyboard.press('Enter');
  await expect(relations).toHaveAttribute('aria-label', 'Relation from Clerk to Customer, helps');

  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.type('calls');
  await page.keyboard.press('Enter');
  await expect(relations).toHaveAttribute('aria-label', 'Relation from Clerk to Customer, calls');

  await page.locator('f-flow').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 2 persons');
  await expect(elements).toHaveCount(4);
  await expect(relations).toHaveCount(2);
});
