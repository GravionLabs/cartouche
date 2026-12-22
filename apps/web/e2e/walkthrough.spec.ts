// The walkthrough of a sequence diagram, against a real layout: what is in view and what stands out.

import type { Page } from '@playwright/test';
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

const NAMES = Array.from({ length: 12 }, (_, i) => `Participant ${i + 1}`);

const WIDE = `kind: sequence-diagram
version: 1
name: Wide
participants:
${NAMES.map((name, i) => `  - { id: p${i + 1}, name: ${name}, kind: participant }\n`).join('')}messages:
  - { id: across, from: p1, to: p12, text: across, kind: sync }
`;

/** The boxes on screen, all of one moment; null for what is absent or not laid out. */
function measure(page: Page, names: readonly string[]) {
  return page.evaluate((participants) => {
    const boxOf = (element: Element | null | undefined) => {
      if (!element?.getClientRects().length) return null;
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const canvas = document.querySelector('cx-sequence-canvas');
    const named = (selector: string, name: string) =>
      [...(canvas?.querySelectorAll(selector) ?? [])].find((e) => e.textContent?.trim() === name);
    return {
      area: boxOf(canvas),
      panel: boxOf(document.querySelector('cx-walkthrough-panel cx-inspector-frame')),
      shown: participants.map((name) => ({
        name,
        box: boxOf(named('.pinned', name) ?? named('.cx-seq-participant .head', name)),
      })),
    };
  }, names);
}

/**
 * Each participant is shown by its head or, where that is not in view, by its name: those of
 * `pinned`. Waits until that is what is visible, then measures once: a name may go while the canvas
 * moves, and a call that waits for its element then never returns.
 */
async function expectClear(
  page: Page,
  names: readonly string[],
  pinned: readonly string[],
): Promise<void> {
  const canvas = page.locator('cx-sequence-canvas');
  try {
    // The heads first: before the canvas has moved to the message, no name is pinned either.
    for (const name of names.filter((n) => !pinned.includes(n))) {
      const head = canvas.locator('.cx-seq-participant .head').filter({
        has: page.getByText(name, { exact: true }),
      });
      await expect(head, name).toBeInViewport();
    }
    await expect(canvas.locator('.pinned')).toHaveText([...pinned]);
  } catch (error) {
    const measured = JSON.stringify(await measure(page, names));
    throw new Error(`${(error as Error).message}\nMeasured: ${measured}`, { cause: error });
  }

  const { area, panel, shown } = await measure(page, names);
  for (const { name, box } of shown) {
    const boxes = `${name}: ${JSON.stringify({ box, area, panel })}`;
    for (const measured of [box, area, panel]) expect(measured, boxes).not.toBeNull();
    expect(box!.x, boxes).toBeGreaterThanOrEqual(area!.x);
    expect(box!.y, boxes).toBeGreaterThanOrEqual(area!.y);
    expect(box!.x + box!.width, boxes).toBeLessThanOrEqual(area!.x + area!.width);
    expect(box!.y + box!.height, boxes).toBeLessThanOrEqual(area!.y + area!.height);
    const under =
      box!.x < panel!.x + panel!.width &&
      box!.x + box!.width > panel!.x &&
      box!.y < panel!.y + panel!.height &&
      box!.y + box!.height > panel!.y;
    expect(under, `under the panel, ${boxes}`).toBe(false);
  }
}

for (const width of [1280, 800]) {
  test(`keeps the participants of a message across a wide diagram clear, at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await openFile(page, 'wide.uml.yaml', WIDE);
    const canvas = page.locator('cx-sequence-canvas');
    await expect(canvas.locator('.cx-seq-message')).toHaveCount(1);
    for (let i = 0; i < 4; i++) await page.locator('[data-action="zoom-in"]').click();

    await page.locator('[data-action="walkthrough"]').click();
    const panel = page.locator('cx-walkthrough-panel cx-inspector-frame');
    await expect(panel).toBeVisible();

    const ends = [NAMES[0]!, NAMES[11]!];
    await expectClear(page, ends, []);

    // The window gets narrower after the step: the panel then covers more of the diagram.
    await page.setViewportSize({ width: width - 200, height: 720 });
    await expectClear(page, ends, [NAMES[11]!]);
  });
}
