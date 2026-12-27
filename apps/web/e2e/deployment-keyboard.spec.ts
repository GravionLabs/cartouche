// A deployment diagram drawn with the keyboard alone.

import { expect, test, newDiagramByKeyboard } from './fixtures';

test('draw a deployment diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  const elements = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const relations = canvas.locator('.f-connection[aria-label*=" from "]');

  await newDiagramByKeyboard(page, 'Deployment diagram');
  await canvas.getByRole('button', { name: 'Add node' }).press('Enter');
  await expect(elements).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Web');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Web');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Database');
  await page.keyboard.press('Enter');
  await expect(elements).toHaveCount(2);

  // From the new node, which is selected, back to the first.
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('body > [aria-live]')).toContainText(['Node Web, target']);
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Communication path from Database to Web added');

  await page.keyboard.press('Enter');
  const label = canvas.getByRole('textbox', { name: 'Label' });
  await expect(label).toBeFocused();
  await page.keyboard.type('TCP');
  await page.keyboard.press('Enter');
  await expect(relations).toHaveAttribute(
    'aria-label',
    'Communication path from Database to Web, TCP',
  );

  await page.locator('[data-action="add-artifact"]').press('Enter');
  await expect(elements).toHaveCount(3);
  await page.locator('f-flow').focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 2 nodes and 1 artifact');
  await expect(elements).toHaveCount(6);
  await expect(relations).toHaveCount(2);
});
