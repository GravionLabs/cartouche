// A state diagram against real clicks: make, connect, move a state with others inside, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-state-canvas');
const states = (page: Page) => canvas(page).locator('.f-node');
const groups = (page: Page) => canvas(page).locator('.f-group');
const state = (page: Page, name: string) =>
  states(page).filter({ has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) });
const transitions = (page: Page) => canvas(page).locator('.f-connection[aria-label*=" from "]');

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

test('new, rename, connect, save and open a state diagram', async ({ page }) => {
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty state diagram' }).click();
  await canvas(page).getByRole('button', { name: 'Add state' }).click();
  await expect(states(page)).toHaveCount(1);
  await states(page).locator('.name').dblclick();
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await field.fill('Open');
  await field.press('Enter');
  await page.locator('[data-action="add-start"]').click();
  await expect(states(page)).toHaveCount(2);

  const start = canvas(page).locator('.f-node[aria-label="Start"]');
  await start.hover();
  await drag(page, await middle(start.locator('.cx-dot')), await middle(state(page, 'Open')));
  await expect(transitions(page)).toHaveAttribute('aria-label', 'Transition from Start to Open');

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: state-diagram');

  await openFile(page, 'again.uml.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(transitions(page)).toHaveCount(1);
});

test('move a state with others inside and draw transitions to and from it', async ({ page }) => {
  await openFile(
    page,
    'nested.uml.yaml',
    `kind: state-diagram
version: 1
name: Nested
states:
  - id: active
    name: Active
  - id: idle
    name: Idle
    parent: active
    position: { x: 40, y: 80 }
  - id: busy
    name: Busy
    parent: active
    position: { x: 260, y: 80 }
  - id: off
    name: Off
    position: { x: 520, y: 80 }
`,
  );
  await expect(groups(page)).toHaveCount(1);
  const group = groups(page);
  const idle = state(page, 'Idle');
  await middle(idle);
  const before = (await idle.boundingBox())!;

  // By its heading, not by a state inside it.
  const heading = await middle(group.locator('.state-heading'));
  await drag(page, heading, { x: heading.x, y: heading.y + 120 });
  await expect.poll(async () => (await idle.boundingBox())!.y).toBeGreaterThan(before.y + 80);

  // To the state with others inside: dropped on its heading.
  const off = state(page, 'Off');
  await off.hover();
  await drag(
    page,
    await middle(off.locator('.cx-dot')),
    await middle(group.locator('.state-heading')),
  );
  await expect(transitions(page)).toHaveAttribute('aria-label', 'Transition from Off to Active');

  // From it, and to a state inside: the innermost under the pointer is the end.
  await group.locator('.state-heading').hover();
  await drag(page, await middle(group.locator(':scope > .cx-dot')), await middle(off));
  await expect(
    canvas(page).locator('.f-connection[aria-label^="Transition from Active to Off"]'),
  ).toHaveCount(1);
  await off.hover();
  await drag(page, await middle(off.locator('.cx-dot')), await middle(state(page, 'Busy')));
  await expect(
    canvas(page).locator('.f-connection[aria-label^="Transition from Off to Busy"]'),
  ).toHaveCount(1);

  // On the empty part of the state around, the line ends at that state.
  const box = (await group.boundingBox())!;
  await off.hover();
  await drag(page, await middle(off.locator('.cx-dot')), {
    x: box.x + box.width / 2,
    y: box.y + box.height - 12,
  });
  await expect(
    canvas(page).locator('.f-connection[aria-label^="Transition from Off to Active"]'),
  ).toHaveCount(2);
});
