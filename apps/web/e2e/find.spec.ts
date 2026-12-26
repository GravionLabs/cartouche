// Finding an element, in a real browser: only there does the layout say what is visible.

import { expect, openFile, test } from './fixtures';

// Far enough apart that the last class is not in view at the start of a fitted neighbourhood.
const CLASSES = `kind: class-diagram
version: 1
name: Far apart
classes:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
  - id: invoice
    name: Invoice
    position: { x: 6000, y: 4000 }
`;

test('find a class, bring it into view and close the search', async ({ page }) => {
  await openFile(page, 'far.uml.yaml', CLASSES);
  const canvas = page.locator('cx-class-canvas');
  const card = canvas.locator('.f-node', { hasText: 'Invoice' });
  // In view only once the diagram was fitted on opening; a zoom before that fit would be undone by it.
  await expect(card).toBeInViewport();
  // From 100 % the other class is far outside.
  for (let i = 0; i < 8; i++) await page.keyboard.press('+');
  await expect(card).not.toBeInViewport();

  await page.keyboard.press('Control+f');
  const field = page.getByRole('searchbox', { name: 'Find an element' });
  await expect(field).toBeFocused();
  await field.pressSequentially('invo');
  const count = page.locator('cx-find [role=status]');
  await expect(count).toHaveText('1 hit');
  await expect(card).not.toBeInViewport();

  await field.press('Enter');
  await expect(count).toHaveText('1 of 1 hit');
  await expect(canvas.locator('.f-node.f-selected', { hasText: 'Invoice' })).toBeInViewport();
  await expect(field).toBeFocused();

  // Visible already: the view stays.
  // The move is animated: first until the card rests.
  await page.waitForTimeout(1000);
  const before = await card.boundingBox();
  await field.press('Shift+Enter');
  await page.waitForTimeout(500);
  expect(await card.boundingBox()).toEqual(before);

  await field.press('Escape');
  await expect(field).toBeHidden();
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(1);
});

test('a hit found in a view zoomed far out is shown readably, and Z shows the selection', async ({
  page,
}) => {
  await openFile(page, 'far.uml.yaml', CLASSES);
  const canvas = page.locator('cx-class-canvas');
  const card = canvas.locator('.f-node', { hasText: 'Invoice' });
  await expect(card).toBeInViewport();
  // The width at 100 %.
  const full = await card.evaluate((node) => (node as HTMLElement).offsetWidth);
  const width = async () => (await card.boundingBox())!.width;
  for (let i = 0; i < 12; i++) await page.keyboard.press('-');
  await expect.poll(width).toBeLessThan(full / 2);

  await page.keyboard.press('Control+f');
  const field = page.getByRole('searchbox', { name: 'Find an element' });
  await field.pressSequentially('invo');
  await field.press('Enter');
  await expect.poll(width).toBeGreaterThan(full * 0.74);
  await expect(card).toBeInViewport();

  await field.press('Escape');
  // All of the diagram: both classes selected, far apart, fit only zoomed out.
  await page.keyboard.press('Control+a');
  await page.keyboard.press('z');
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect(canvas.locator('.f-node', { hasText: 'Order' })).toBeInViewport({ ratio: 1 });
});
