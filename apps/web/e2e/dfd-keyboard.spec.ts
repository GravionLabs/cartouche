// A data flow diagram drawn with the keyboard alone.

import { expect, test, newDiagramByKeyboard } from './fixtures';

test('draw a data flow diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-dfd-canvas');
  const elements = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const text = canvas.getByRole('textbox', { name: 'Text' });
  const flows = canvas.locator('.f-connection[aria-label^="Flow from "]');

  await newDiagramByKeyboard(page, 'Data flow diagram');
  // The type of the first element is chosen with its button.
  await page.locator('[data-action="add-external"]').press('Enter');
  await expect(elements).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Customer');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Customer');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Order');
  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.type('basket');
  await page.keyboard.press('Enter');
  await expect(elements).toHaveCount(2);
  await expect(flows).toHaveAttribute('aria-label', 'Flow from Customer to Order, basket');

  await page.keyboard.press('Shift+N');
  const menu = page.getByRole('menu', { name: 'Add the next element' });
  await expect(menu.getByRole('menuitem', { name: 'Process' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await page.keyboard.type('Orders');
  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(elements).toHaveCount(3);
  await expect(flows).toHaveCount(2);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 1 external entity, 1 process and 1 data store');
  await expect(elements).toHaveCount(6);
  await expect(flows).toHaveCount(4);
});
