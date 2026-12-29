// Packages in packages against real clicks: drag one into another, give up with Escape, undo.

import { expect, openFile, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';

const canvas = (page: Page) => page.locator('cx-class-canvas');
const group = (page: Page, name: string) =>
  canvas(page).locator(`.f-group[aria-label^="Package ${name}"]`);

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('drag a package with a class into another one', async ({ page }) => {
  await openFile(
    page,
    'packages.uml.yaml',
    `kind: class-diagram
version: 1
name: Packages
packages:
  - { id: orders, name: Orders, position: { x: 0, y: 0 } }
  - { id: domain, name: Domain, position: { x: 420, y: 0 }, size: { width: 300, height: 320 } }
classes:
  - { id: order, name: Order, package: orders, position: { x: 24, y: 48 } }
`,
  );
  await expect(canvas(page).locator('.f-group')).toHaveCount(2);
  const head = group(page, 'Orders').locator('.package-head');
  const from = await middle(head);
  const to = await middle(group(page, 'Domain'));
  const inDomain = canvas(page).locator('.f-group[aria-label="Package Orders, in package Domain"]');

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await expect(group(page, 'Domain').locator('.drop-target')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(canvas(page).locator('.drop-target')).toHaveCount(0);
  await expect(inDomain).toHaveCount(0);

  const again = await middle(head);
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expect(inDomain).toHaveCount(1);
  await expect(
    canvas(page).locator('.f-node[aria-label="Class Order, in package Orders"]'),
  ).toHaveCount(1);
  await expect(canvas(page).getByRole('status')).toHaveText('Orders moved into Domain');

  await page.keyboard.press('Control+z');
  await expect(inDomain).toHaveCount(0);
});

test('a relation let go in a package adds a class there, in one step of undo', async ({ page }) => {
  await openFile(
    page,
    'let-go.uml.yaml',
    `kind: class-diagram
version: 1
name: Let go
packages:
  - { id: domain, name: Domain, position: { x: 0, y: 0 }, size: { width: 600, height: 400 } }
classes:
  - { id: order, name: Order, package: domain, position: { x: 24, y: 48 } }
`,
  );
  const order = canvas(page).locator('.f-node[aria-label="Class Order, in package Domain"]');
  const relations = canvas(page).locator('.f-connection[aria-label*=" from "]');
  const into = await middle(group(page, 'Domain'));
  await order.hover();
  const from = await middle(order.locator('.cx-dot'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(into.x, into.y, { steps: 10 });
  await page.mouse.up();

  const dialog = canvas(page).getByRole('dialog', { name: 'Relation from Order to the new class' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter');
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill('Invoice');
  await field.press('Enter');
  await expect(
    canvas(page).locator('.f-node[aria-label="Class Invoice, in package Domain"]'),
  ).toHaveCount(1);
  await expect(relations).toHaveAttribute('aria-label', 'Association from Order to Invoice');

  await page.keyboard.press('Control+z');
  await expect(canvas(page).locator('.f-node')).toHaveCount(1);
  await expect(relations).toHaveCount(0);
});
