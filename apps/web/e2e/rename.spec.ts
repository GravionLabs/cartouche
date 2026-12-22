// Renaming with a double click, against real clicks: the layout, f-flow and its zoom get them first.

import { expect, openFile, test } from './fixtures';

const CLASSES = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
`;

const SEQUENCE = `kind: sequence-diagram
version: 1
name: Sign in
participants:
  - id: user
    name: User
    kind: actor
  - id: auth
    name: Auth
    kind: control
messages:
  - fragment: opt
    label: password is right
    messages:
      - id: welcome
        from: auth
        to: user
        text: welcome
        kind: reply
`;

test('rename in a class diagram with a double click', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', CLASSES);
  const canvas = page.locator('cx-class-canvas');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const name = canvas.locator('.name');
  const packageName = canvas.locator('.package-name');

  // A click selects only, and so does a click followed by a drag.
  await name.click();
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(1);
  const box = (await name.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 80, { steps: 10 });
  await page.mouse.up();
  await expect(field).toHaveCount(0);

  await name.dblclick();
  await expect(field).toBeFocused();
  // The name is selected: typing replaces it.
  await page.keyboard.type('Purchase');
  await page.keyboard.press('Enter');
  await expect(name).toHaveText('Purchase');

  await packageName.dblclick();
  await expect(field).toBeFocused();
  await page.keyboard.type('Core');
  await page.keyboard.press('Enter');
  await expect(packageName).toHaveText('Core');
  await page.locator('[data-action="undo"]').click();
  await expect(packageName).toHaveText('Domain');
});

test('edit the texts of a sequence diagram with a double click', async ({ page }) => {
  await openFile(page, 'sign-in.uml.yaml', SEQUENCE);
  const canvas = page.locator('cx-sequence-canvas');
  const field = canvas.locator('textarea.rename');

  // By their texts: f-flow sorts a selected node behind the others.
  for (const [selector, before, after] of [
    ['.head .name', 'User', 'Guest'],
    ['.message .text', 'welcome', 'hello'],
    ['.condition', '[password is right]', '[known]'],
  ] as const) {
    const texts = canvas.locator(selector);
    await texts.filter({ hasText: before }).dblclick();
    await expect(field).toBeFocused();
    await page.keyboard.type(after.replace(/^\[|\]$/g, ''));
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(texts.filter({ hasText: after })).toHaveCount(1);
  }

  await page.locator('[data-action="walkthrough"]').click();
  await canvas.locator('.head .name').filter({ hasText: 'Guest' }).dblclick();
  await expect(field).toHaveCount(0);
});
