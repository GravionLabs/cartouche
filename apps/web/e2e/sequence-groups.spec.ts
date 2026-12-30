import { expect, openFile, test } from './fixtures';

const FILE = `kind: sequence-diagram
version: 1
name: Order
participants:
  - id: customer
    kind: actor
    name: Customer
  - id: shop
    kind: participant
    name: Shop
  - id: orders
    kind: participant
    name: Orders
messages:
  - id: place
    from: customer
    to: shop
    text: place an order
    kind: sync
`;

test('groups two participants and drags a third in', async ({ page }) => {
  await openFile(page, 'order.uml.yaml', FILE);
  const head = (name: string) =>
    page.locator('.cx-seq-participant .head').filter({ hasText: name });
  const box = page.locator('.cx-seq-group');

  await head('Shop').click();
  // The browser of the tests says that it runs on Windows, so Control is its key on every host.
  await head('Orders').click({ modifiers: ['Control'] });
  await page.keyboard.press('Control+g');
  const name = page.getByRole('textbox', { name: 'Group name' });
  await name.fill('System');
  await name.press('Enter');
  await expect(box).toHaveAttribute('aria-label', 'Group System: Shop, Orders');

  // Between the two of the group.
  const from = (await head('Customer').boundingBox())!;
  const left = (await head('Shop').boundingBox())!;
  const right = (await head('Orders').boundingBox())!;
  const middle = (left.x + left.width / 2 + right.x + right.width / 2) / 2;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(middle, from.y + from.height / 2, { steps: 12 });
  await expect(page.locator('.participants.drop')).toHaveCount(1);
  await page.mouse.up();

  await expect(box).toHaveAttribute('aria-label', 'Group System: Shop, Customer, Orders');
  await page.locator('.group-name', { hasText: 'System' }).click();
  await expect(page.locator('cx-sequence-inspector input[name="name"]')).toHaveValue('System');
});
