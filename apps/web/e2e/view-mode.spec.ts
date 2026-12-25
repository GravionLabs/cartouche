// The view mode in a real browser, where the dots are hidden by the style sheet.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, openFile, test } from './fixtures';

const EXAMPLES = join(import.meta.dirname, '../../../docs/examples');
const example = (name: string) => readFile(join(EXAMPLES, name), 'utf8');

test('the view mode hides what adds something, until it is switched off or the page is left', async ({
  page,
}) => {
  await openFile(page, 'order-domain.uml.yaml', await example('order-domain.uml.yaml'));
  const eye = page.getByRole('button', { name: 'View mode' });
  const node = page.locator('cx-class-canvas .f-node').first();
  await node.click();
  await expect(node.locator('.cx-dot')).toBeVisible();
  await expect(page.locator('cx-member-bar')).toBeVisible();

  await eye.click();
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await expect(node.locator('.cx-dot')).toBeHidden();
  await expect(page.locator('cx-member-bar')).toHaveCount(0);

  // It holds for the next document too.
  await openFile(page, 'place-order.uml.yaml', await example('place-order.uml.yaml'));
  await expect(page.locator('cx-sequence-canvas .f-node').first()).toBeVisible();
  await expect(page.locator('.plus')).toHaveCount(0);
  await page.keyboard.press('v');
  await expect(page.locator('.plus').first()).toBeVisible();

  await page.keyboard.press('v');
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await openFile(page, 'place-order.uml.yaml', await example('place-order.uml.yaml'));
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.plus').first()).toBeVisible();
});

test('a use case diagram has no dots in view mode, and its elements are still selected and moved', async ({
  page,
}) => {
  await openFile(
    page,
    'shop.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
`,
  );
  const canvas = page.locator('cx-use-case-canvas');
  const customer = canvas.locator('.f-node[aria-label="Actor Customer"]');
  const order = canvas.locator('.f-node[aria-label="Use case Order"]');
  const shown = canvas.locator('.cx-dot').filter({ visible: true });
  // Stays where it is: the view is fitted with an animation.
  await order.click({ trial: true });
  await order.locator('.name').click();
  await expect(order).toHaveClass(/f-selected/);
  await expect(order.locator('.cx-dot').first()).toBeVisible();

  await page.keyboard.press('v');
  await expect(shown).toHaveCount(0);
  await expect(order).toHaveClass(/f-selected/);

  await customer.locator('.name').click();
  await expect(customer).toHaveClass(/f-selected/);
  await expect(shown).toHaveCount(0);
  const before = (await customer.boundingBox())!;
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await customer.boundingBox())!.y).toBeGreaterThan(before.y);

  await page.keyboard.press('v');
  await expect(customer.locator('.cx-dot').first()).toBeVisible();
});
