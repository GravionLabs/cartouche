// An activity diagram drawn with the keyboard alone.

import { expect, test } from './fixtures';

test('draw an activity diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-activity-canvas');
  const nodes = canvas.locator('.f-node');
  const said = canvas.locator('.announcement');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const flows = canvas.locator('.f-connection[aria-label^="Flow from "]');

  await page.locator('[data-file="new"]').first().press('Enter');
  await page.getByRole('button', { name: 'Empty activity diagram' }).press('Enter');
  await page.locator('[data-action="add-start"]').press('Enter');
  await expect(nodes).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Ship');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Ship');
  await expect(nodes).toHaveCount(2);

  // From Ship, which is selected, a flow can only lead to what is not a start.
  await page.locator('[data-action="add-end"]').press('Enter');
  await expect(nodes).toHaveCount(3);
  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('c');
  await page.keyboard.press('Enter');
  await expect(flows).toHaveCount(1);
  await expect(said).toHaveText(/^Flow from Start to .+ added$/);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 3 nodes');
  await expect(nodes).toHaveCount(6);
  await expect(flows).toHaveCount(2);
});
