// What a fitted diagram keeps clear of: nothing that floats over the canvas lies over a class or the
// title of a package.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { ACTIVITY_BAR, expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');
const PANELS = [
  'cx-relation-legend',
  'cx-diagram-details',
  'cx-inspector-frame',
  'cx-editor-toolbar',
];
const COVERABLE = 'cx-class-canvas .class-card, cx-class-canvas .package-name';

/**
 * Sizes the window so that the editor, beside the rail and a docked inspector, is as wide as in a
 * window of `width + ACTIVITY_BAR` without them.
 */
async function editorWidth(page: Page, width: number): Promise<void> {
  const editor = page.locator('.hx-app-shell-content');
  // The frame takes 60 px of such a window: the activity bar, its gaps and the borders.
  const wanted = width + ACTIVITY_BAR - 60;
  let window = width + ACTIVITY_BAR;
  // More than once: from 800 px of the window on the panel is there and takes its room.
  for (let at = 0; at < 3; at++) {
    await page.setViewportSize({ width: window, height: 800 });
    window += wanted - Math.round((await editor.boundingBox())!.width);
  }
}

const legend = (page: Page) => page.locator('cx-relation-legend details');

async function openSample(page: Page): Promise<void> {
  await openFile(page, 'order-domain.uml.yaml', await readFile(SAMPLE, 'utf8'));
  await expect(page.locator('cx-class-canvas .f-node')).toHaveCount(7);
}

/** The classes and titles that lie under a panel, as `panel > text`. */
const covered = (page: Page) =>
  page.evaluate(
    ([panels, coverable]) =>
      panels.flatMap((panel) => {
        // The inspector is there only with a selection.
        const over = document.querySelector(panel)?.getBoundingClientRect();
        if (!over) return [];
        return [...document.querySelectorAll(coverable)]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.left < over.right &&
              box.right > over.left &&
              box.top < over.bottom &&
              box.bottom > over.top
            );
          })
          .map((element) => `${panel} > ${element.textContent.trim().split(/\s+/)[0]}`);
      }),
    [PANELS, COVERABLE] as const,
  );

/** Where the classes are, once the view has stopped moving. */
async function places(page: Page): Promise<string> {
  const read = () =>
    page
      .locator(COVERABLE)
      // In any order: the flow moves a selected card among the others.
      .evaluateAll((all) =>
        all
          .map((e) => {
            const { x, y, width, height } = e.getBoundingClientRect();
            return [x, y, width, height].map(Math.round).join(' ');
          })
          .sort()
          .join(),
      );
  let last = '';
  await expect
    .poll(async () => {
      const before = last;
      last = await read();
      return last === before;
    })
    .toBe(true);
  return last;
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
]) {
  test.describe(`in a window of ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('nothing lies under a panel after opening and after Fit', async ({ page }) => {
      await openSample(page);
      await places(page);
      expect(await covered(page)).toEqual([]);

      await page.locator('[data-action="fit"]').click();
      await places(page);
      expect(await covered(page)).toEqual([]);
    });
  });
}

/** One package, high enough that the room at the top decides how large it is shown. */
const ONE_PACKAGE = `kind: class-diagram
version: 1
name: One package
packages:
  - id: domain
    name: Domain
    position: { x: 40, y: 40 }
    size: { width: 1000, height: 900 }
classes:
  - { id: order, name: Order, package: domain, position: { x: 80, y: 120 } }
  - { id: line, name: OrderLine, package: domain, position: { x: 600, y: 600 } }
relations:
  - { id: holds, kind: association, from: order, to: line }
`;

for (const width of [800, 700]) {
  test(`on a narrow canvas of ${width} px and its frame the folded legend costs no room`, async ({
    page,
  }) => {
    await editorWidth(page, width);
    await openFile(page, 'one-package.uml.yaml', ONE_PACKAGE);
    await expect(page.locator('cx-class-canvas .f-node')).toHaveCount(2);
    await expect(legend(page)).not.toHaveAttribute('open');
    await places(page);
    expect(await covered(page)).toEqual([]);
    // The card does not hide the legend.
    await legend(page).locator('summary').click({ trial: true });

    const fitted = async () => {
      await page.locator('[data-action="fit"]').click();
      await places(page);
      return (await page.locator('cx-class-canvas .f-group').boundingBox())!.width;
    };
    const withLegend = await fitted();
    await page.addStyleTag({ content: 'cx-relation-legend { display: none }' });
    expect(withLegend).toBeCloseTo(await fitted(), 1);
  });
}

test('the legend starts folded without room, and keeps what the user chooses', async ({ page }) => {
  // Low enough for the unfolded legend to take width the diagram needs.
  await editorWidth(page, 1100);
  await openSample(page);
  await expect(legend(page)).not.toHaveAttribute('open');

  const before = await places(page);
  await legend(page).locator('summary').click();
  await expect(legend(page)).toHaveAttribute('open');
  expect(await places(page)).toBe(before);
  await legend(page).locator('summary').click();
  await expect(legend(page)).not.toHaveAttribute('open');
  expect(await places(page)).toBe(before);
  await legend(page).locator('summary').click();

  await page.reload();
  await openSample(page);
  await expect(legend(page)).toHaveAttribute('open');
});

test('the docked inspector covers nothing: Fit and a click use the whole canvas', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSample(page);
  const inspector = page.locator('cx-inspector-frame');
  const fit = async () => {
    await page.locator('[data-action="fit"]').click();
    return places(page);
  };
  const without = await fit();
  await expect(inspector).toHaveCount(0);

  // A selection moves nothing and Fit is the same with it: the panel takes no room of the canvas.
  const cards = page.locator('cx-class-canvas .class-card');
  const lefts = await cards.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().left));
  await cards.nth(lefts.indexOf(Math.min(...lefts))).click();
  await expect(inspector).toBeVisible();
  expect(await places(page)).toBe(without);

  expect(await fit()).toBe(without);
  expect(await covered(page)).toEqual([]);

  await page.locator('cx-inspector-frame .close').click();
  await expect(inspector).toHaveCount(0);
  expect(await fit()).toBe(without);
});

test('a click on a class that the floating inspector would cover moves it into view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 799, height: 800 });
  await openFile(
    page,
    'wide.uml.yaml',
    `kind: class-diagram
version: 1
name: Wide
classes:
  - { id: left, name: Left, position: { x: 0, y: 200 } }
  - { id: right, name: Right, position: { x: 1400, y: 200 } }
`,
  );
  await expect(page.locator('cx-class-canvas .f-node')).toHaveCount(2);
  const before = await places(page);
  const right = page.locator('cx-class-canvas .class-card', { hasText: 'Right' });
  const card = (await right.boundingBox())!;

  await right.click();

  const inspector = page.locator('cx-inspector-frame');
  await expect(inspector).toBeVisible();
  // The view waits for a second click before it moves.
  await expect.poll(() => places(page)).not.toBe(before);
  const panel = (await inspector.boundingBox())!;
  const shown = (await right.boundingBox())!;
  // It would have been under the panel, and is not now.
  expect(card.x + card.width).toBeGreaterThan(panel.x);
  expect(shown.x + shown.width <= panel.x || shown.y >= panel.y + panel.height).toBe(true);
});
