// The walkthrough of a sequence diagram, against a real layout: what is in view and what stands out.

import { expect, openFile, test } from './fixtures';

const messages = Array.from(
  { length: 30 },
  (_, i) => `  - id: m${i + 1}
    from: a
    to: b
    text: step ${i + 1}
    kind: sync
`,
).join('');

const LONG = `kind: sequence-diagram
version: 1
name: Long
participants:
  - id: a
    name: Alice
    kind: actor
  - id: b
    name: Bob
    kind: participant
messages:
${messages}`;

test('walk through a long sequence diagram', async ({ page }) => {
  await openFile(page, 'long.uml.yaml', LONG);
  const canvas = page.locator('cx-sequence-canvas');
  // Opened, the whole diagram is in view; zoomed in, it has to scroll.
  await expect(canvas.locator('.cx-seq-message')).toHaveCount(30);
  for (let i = 0; i < 4; i++) await page.locator('[data-action="zoom-in"]').click();
  const current = canvas.locator('.cx-seq-message.cx-walk-current');
  const later = canvas.locator('.cx-seq-message.cx-walk-later').first();

  await page.locator('[data-action="walkthrough"]').click();
  const panel = page.locator('cx-walkthrough-panel');
  await expect(panel.getByRole('status')).toContainText('Message 1 of 30');
  await expect(current).toContainText('step 1');
  await expect(current).toBeInViewport();
  await expect(later).toHaveCSS('opacity', '0.25');

  await page.keyboard.press('ArrowRight');
  await expect(current).toContainText('step 2');
  await page.keyboard.press('End');
  await expect(current).toContainText('step 30');
  await expect(current).toBeInViewport();
  // The heads are above the view by now: the names stay at its top.
  await expect(canvas.locator('.pinned')).toHaveText(['Alice', 'Bob']);

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(canvas.locator('.cx-walk-later, .pinned')).toHaveCount(0);
});
