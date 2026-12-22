// What a fitted diagram keeps clear of: nothing that floats over the canvas lies over a class or the
// title of a package.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const SAMPLE = join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml');
const PANELS = [
  'cx-relation-legend',
  'cx-diagram-details',
  'cx-inspector-frame',
  'cx-editor-toolbar',
];
const COVERABLE = 'cx-class-canvas .class-card, cx-class-canvas .package-name';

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
        const over = document.querySelector(panel)!.getBoundingClientRect();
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
      .evaluateAll((all) => JSON.stringify(all.map((e) => e.getBoundingClientRect())));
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
  test(`on a narrow canvas of a window ${width} px wide the folded legend costs no room`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await openFile(page, 'one-package.uml.yaml', ONE_PACKAGE);
    await expect(page.locator('cx-class-canvas .f-node')).toHaveCount(2);
    await expect(legend(page)).not.toHaveAttribute('open');
    await places(page);
    expect(await covered(page)).toEqual([]);
    // Neither the card nor the inspector hides the legend.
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
  await page.setViewportSize({ width: 1100, height: 800 });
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
