// A state diagram drawn with the keyboard alone.

import { expect, test } from './fixtures';

test('draw a state diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-state-canvas');
  const states = canvas.locator('.f-node');
  const said = canvas.getByRole('status');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const transitions = canvas.locator('.f-connection[aria-label*=" from "]');

  await page.locator('[data-file="new"]').first().press('Enter');
  await page.getByRole('button', { name: 'Empty state diagram' }).press('Enter');
  await canvas.getByRole('button', { name: 'Add state' }).press('Enter');
  await expect(states).toHaveCount(1);

  await page.locator('f-flow').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('F2');
  await field.fill('Open');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Named Open');

  await page.keyboard.press('n');
  await expect(field).toBeFocused();
  await page.keyboard.type('Done');
  await page.keyboard.press('Enter');
  await expect(states).toHaveCount(2);

  // From Done to the only other state.
  await page.keyboard.press('c');
  await page.keyboard.press('Enter');
  await expect(transitions).toHaveAttribute('aria-label', 'Transition from Done to Open');
  await expect(said).toHaveText('Transition from Done to Open added');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 2 states');
  await expect(states).toHaveCount(4);
  await expect(transitions).toHaveCount(2);
});
