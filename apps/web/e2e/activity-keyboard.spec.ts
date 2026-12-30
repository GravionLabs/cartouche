// An activity diagram drawn with the keyboard alone.

import { expect, test, newDiagramByKeyboard } from './fixtures';

test('draw an activity diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-activity-canvas');
  const nodes = canvas.locator('.f-node');
  const said = canvas.locator('.announcement');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const flows = canvas.locator('.f-connection[aria-label^="Flow from "]');

  await newDiagramByKeyboard(page, 'Activity diagram');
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
  await expect(flows).toHaveCount(1);

  // The end of the flow, chosen from the menu.
  await page.keyboard.press('Shift+N');
  await expect(page.getByRole('menuitem', { name: 'Action' })).toBeFocused();
  // Action, Decision, Fork, End.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'End' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('End added after Ship');
  await expect(nodes).toHaveCount(3);
  await expect(flows).toHaveCount(2);
  await expect(page.locator('f-flow')).toBeFocused();

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(said).toHaveText('Duplicated 3 nodes');
  await expect(nodes).toHaveCount(6);
  await expect(flows).toHaveCount(4);
});

test('manage lanes without the mouse', async ({ page }) => {
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const newLane = inspector.getByRole('textbox', { name: 'Name of a new lane' });
  const said = inspector.getByRole('status');
  const names = inspector.getByRole('textbox', { name: 'Name of the lane' });
  const button = (name: string) => inspector.getByRole('button', { name, exact: true });

  await newDiagramByKeyboard(page, 'Activity diagram');
  await newLane.focus();
  for (const name of ['Sales', 'Stock']) {
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
    await expect(said).toHaveText(`Lane ${name} added`);
    await expect(newLane).toBeFocused();
  }

  // Moved to an end, the lane leaves the focus on the button that takes it back.
  await button('Move Stock up').press('Enter');
  await expect(said).toHaveText('Lane Stock moved up, now 1 of 2');
  await expect(button('Move Stock down')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button('Move Stock up')).toBeFocused();

  await names.first().focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Shop');
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Lane Sales renamed to Shop');
  await expect(names.first()).toBeFocused();

  await button('Remove Shop').press('Enter');
  await expect(button('Remove Stock')).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(names).toHaveCount(2);

  await page.locator('[data-action="add-action"]').press('Enter');
  const lane = inspector.getByRole('combobox', { name: 'Lane' });
  await lane.focus();
  await page.keyboard.type('Stock');
  await expect(said).toHaveText('Action moved into lane Stock');
  await expect(lane).toBeFocused();
});

test('start an empty activity diagram without the mouse', async ({ page }) => {
  const canvas = page.locator('cx-activity-canvas');
  const nodes = canvas.locator('.f-node');

  await newDiagramByKeyboard(page, 'Activity diagram');
  await canvas.getByRole('button', { name: 'Add start' }).press('Enter');
  await expect(nodes).toHaveCount(1);
  await expect(canvas.locator('f-flow')).toBeFocused();

  // The button is gone, and the keys reach the diagram.
  await page.keyboard.press('n');
  await expect(canvas.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await expect(nodes).toHaveCount(2);
});
