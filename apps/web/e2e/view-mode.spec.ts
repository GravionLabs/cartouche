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
