// A diagram of 200 classes in the browser: how long it takes to open, and to move a class. The
// budgets are in docs/specs/performance-budgets.md and follow its rules.

import type { Page } from '@playwright/test';
import { largeClassDiagram } from '@gravionlabs/cartouche-uml/testing/large';
import { expect, test } from './fixtures';

const COUNT = 200;
const BUDGETS = { open: 2_410, move: 1_690 };
const MOVES = 3;

// No trace, unlike the other tests: it takes a snapshot of the page around every action of the
// pointer, which with this many cards takes longer than what the app does for the move.
test.use({ trace: 'off' });

/** Two frames on: what changed is drawn. */
const drawn = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

function report(what: keyof typeof BUDGETS, milliseconds: number): void {
  const budget = BUDGETS[what];
  const line = `${what} in a class diagram of ${COUNT} classes: ${Math.round(milliseconds)} ms of ${budget} ms`;
  console.log(`perf: ${line}`);
  if (milliseconds > budget * 0.7) console.log(`::warning title=Performance budget::${line}`);
  expect(milliseconds, line).toBeLessThanOrEqual(budget);
}

test('opens 200 classes and moves one within the budgets', async ({ page }) => {
  // JSON, which the app opens like YAML, needs no serializer here.
  const content = JSON.stringify(largeClassDiagram(COUNT));
  const nodes = page.locator('cx-class-canvas .f-node');

  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-file="open"]').first().click();
  const files = await chooser;
  const opening = performance.now();
  await files.setFiles({
    name: 'large.uml.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
  await page.waitForFunction(
    (count) => document.querySelectorAll('cx-class-canvas .f-node').length === count,
    COUNT,
  );
  await drawn(page);
  report('open', performance.now() - opening);
  await expect(nodes).toHaveCount(COUNT);

  const moves: number[] = [];
  for (let move = 0; move < MOVES; move++) {
    // A class that nothing covers: the inspector and the toolbar float over the canvas. Waited for,
    // as the view may not be fitted yet.
    const found = await page.waitForFunction(() => {
      const all = [...document.querySelectorAll('cx-class-canvas .f-node')];
      const index = all.findIndex((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
      // From one, as 0 would mean to go on waiting.
      return index + 1;
    });
    const index = (await found.jsonValue()) - 1;
    const node = nodes.nth(index);
    await node.click({ trial: true });
    const box = (await node.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const before = await node.evaluate((element) => (element as HTMLElement).style.transform);

    await page.mouse.move(x, y);
    // From the press to the drawn result; getting the pointer there is not part of the move.
    const moving = performance.now();
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 20, { steps: 2 });
    await page.mouse.up();
    await page.waitForFunction(
      ([at, old]) =>
        document.querySelectorAll<HTMLElement>('cx-class-canvas .f-node')[at]!.style.transform !==
        old,
      [index, before] as const,
    );
    await drawn(page);
    moves.push(performance.now() - moving);
  }
  // The moves reached the document, not only the screen.
  await expect(page.locator('[data-action="undo"]')).not.toHaveAttribute('aria-disabled', 'true');
  report('move', moves.sort((a, b) => a - b)[Math.floor(MOVES / 2)]!);
});
