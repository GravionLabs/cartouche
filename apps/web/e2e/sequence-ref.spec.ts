// A reference to another interaction, added from the toolbar and edited in the inspector.

import { expect, openFile, test } from './fixtures';

const CHECKOUT = `kind: sequence-diagram
version: 1
name: Checkout
participants:
  - { id: user, name: User, kind: actor }
  - { id: shop, name: Shop, kind: control }
messages:
  - { id: order, from: user, to: shop, text: order, kind: sync }
`;

test('add a reference for the selected participants and name it', async ({ page }) => {
  await openFile(page, 'checkout.uml.yaml', CHECKOUT);
  const canvas = page.locator('cx-sequence-canvas');
  await canvas.locator('.head .name', { hasText: 'User' }).click();
  // The browser of the tests says that it runs on Windows, so the canvas adds to the selection with
  // Control on every host.
  await canvas.locator('.head .name', { hasText: 'Shop' }).click({ modifiers: ['Control'] });
  await page.locator('[data-action="add-ref"]').click();

  const reference = canvas.locator('.reference');
  await expect(reference.locator('.operator')).toHaveText('ref');
  await expect(reference.locator('.reference-text')).toHaveText('Interaction');

  const inspector = page.locator('cx-inspector-frame');
  await inspector.locator('textarea[name="ref"]').fill('Payment');
  await inspector.locator('textarea[name="ref"]').press('Enter');
  await expect(reference.locator('.reference-text')).toHaveText('Payment');
  await expect(inspector.locator('input[name="over"]:checked')).toHaveCount(2);

  // It is drawn across both lifelines.
  const box = (await reference.boundingBox())!;
  for (const head of await canvas.locator('.head').all()) {
    const { x, width } = (await head.boundingBox())!;
    expect(box.x).toBeLessThan(x + width / 2);
    expect(box.x + box.width).toBeGreaterThan(x + width / 2);
  }
});
