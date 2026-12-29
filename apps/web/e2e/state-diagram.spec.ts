// A state diagram against real clicks: make, connect, move a state with others inside, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, openFile, test, newDiagram } from './fixtures';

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
  await newDiagram(page, 'State diagram');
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

  // The inspector of what a gesture selects lies over a part of the canvas.
  const close = () => page.getByRole('button', { name: 'Close', exact: true }).click();

  // To the state with others inside: dropped on its heading.
  await close();
  const off = state(page, 'Off');
  await off.hover();
  await drag(
    page,
    await middle(off.locator('.cx-dot')),
    await middle(group.locator('.state-heading')),
  );
  await expect(transitions(page)).toHaveAttribute('aria-label', 'Transition from Off to Active');

  // From it, and to a state inside: the innermost under the pointer is the end.
  await close();
  await group.locator('.state-heading').hover();
  await drag(page, await middle(group.locator(':scope > .cx-dot')), await middle(off));
  await expect(
    canvas(page).locator('.f-connection[aria-label^="Transition from Active to Off"]'),
  ).toHaveCount(1);
  await close();
  await off.hover();
  await drag(page, await middle(off.locator('.cx-dot')), await middle(state(page, 'Busy')));
  await expect(
    canvas(page).locator('.f-connection[aria-label^="Transition from Off to Busy"]'),
  ).toHaveCount(1);

  // On the empty part of the state around, the line ends at that state.
  await close();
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

test('a state around grows with what is dragged in it', async ({ page }) => {
  await openFile(
    page,
    'deep.uml.yaml',
    `kind: state-diagram
version: 1
name: Deep
states:
  - id: outer
    name: Outer
  - id: inner
    name: Inner
    parent: outer
  - id: leaf
    name: Leaf
    parent: inner
    position: { x: 40, y: 120 }
  - id: plain
    name: Plain
    parent: outer
    position: { x: 320, y: 120 }
`,
  );
  await expect(groups(page)).toHaveCount(2);
  const outer = groups(page).and(page.locator('[aria-label^="State Outer"]'));
  const inner = groups(page).and(page.locator('[aria-label^="State Inner"]'));
  const leaf = state(page, 'Leaf');
  const plain = state(page, 'Plain');
  await middle(leaf);
  const before = {
    inner: (await inner.boundingBox())!,
    leaf: (await leaf.boundingBox())!,
    plain: (await plain.boundingBox())!,
    outer: (await outer.boundingBox())!,
  };

  const heading = await middle(inner.locator('.state-heading'));
  await drag(page, heading, { x: heading.x, y: heading.y + 90 });

  // All the way, not only within the padding of the state around, which grows.
  await expect
    .poll(async () => (await inner.boundingBox())!.y - before.inner.y)
    .toBeGreaterThan(60);
  const moved = (await inner.boundingBox())!.y - before.inner.y;
  expect((await leaf.boundingBox())!.y - before.leaf.y).toBeCloseTo(moved, 0);
  expect((await plain.boundingBox())!.y).toBeCloseTo(before.plain.y, 0);
  const grown = (await outer.boundingBox())!;
  const held = (await inner.boundingBox())!;
  expect(grown.height).toBeGreaterThan(before.outer.height);
  expect(grown.y + grown.height).toBeGreaterThan(held.y + held.height);
});

test('drop a state into another and out again, and give a drag up with Escape', async ({
  page,
}) => {
  await openFile(
    page,
    'drop.uml.yaml',
    `kind: state-diagram
version: 1
name: Drop
states:
  - id: box
    name: Box
    position: { x: 40, y: 80 }
  - id: item
    name: Item
    position: { x: 360, y: 80 }
  - id: other
    name: Other
    position: { x: 360, y: 260 }
transitions:
  - id: go
    from: item
    to: other
`,
  );
  const item = state(page, 'Item');
  const other = state(page, 'Other');
  const box = state(page, 'Box');
  await middle(item);
  const start = (await item.boundingBox())!;
  const marked = canvas(page).locator('.drop-target');
  const over = async (from: Locator, to: Locator) => {
    const at = await middle(from);
    const target = await middle(to);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 10 });
  };

  await over(item, box);
  await expect(marked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(marked).toHaveCount(0);
  await page.mouse.move(10, 300, { steps: 3 });
  await page.mouse.up();
  await expect(groups(page)).toHaveCount(0);
  await expect.poll(async () => (await item.boundingBox())!.x).toBeCloseTo(start.x, 0);
  expect((await item.boundingBox())!.y).toBeCloseTo(start.y, 0);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  const stays = (await other.boundingBox())!;
  await over(item, box);
  await page.mouse.up();
  const group = groups(page);
  await expect(group).toHaveAttribute('aria-label', /^State Box/);
  await expect(canvas(page).getByRole('status')).toHaveText('Item moved into Box');
  expect((await other.boundingBox())!.x).toBeCloseTo(stays.x, 0);
  await expect(transitions(page)).toHaveCount(1);

  // Below all of them, outside.
  const frame = await middle(group.locator('.state-heading'));
  const held = await middle(item);
  const bottom = (await group.boundingBox())!;
  await page.mouse.move(held.x, held.y);
  await page.mouse.down();
  await page.mouse.move(frame.x, bottom.y + bottom.height + 80, { steps: 10 });
  await page.mouse.up();
  await expect(groups(page)).toHaveCount(0);
  await expect(canvas(page).getByRole('status')).toHaveText('Item moved out of Box');
  await expect(transitions(page)).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(groups(page)).toHaveCount(1);
});

test('states are drawn without the frame of the canvas, where the layout puts them', async ({
  page,
}) => {
  await openFile(
    page,
    'frames.uml.yaml',
    `kind: state-diagram
version: 1
name: Frames
states:
  - id: active
    name: Active
  - id: begin
    type: initial
    parent: active
    position: { x: 40, y: 80 }
  - id: idle
    name: Idle
    parent: active
    position: { x: 200, y: 80 }
`,
  );
  const start = canvas(page).locator('.f-node[aria-label="Start"]');
  const drawn: [Locator, string][] = [
    [start, '.state-dot'],
    [state(page, 'Idle'), '.state-card'],
    [groups(page), ':scope > .state-frame'],
  ];
  const expectBare = async () => {
    for (const [node, shape] of drawn) {
      await expect(node).toHaveCSS('border-top-width', '0px');
      await expect(node).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(node).toHaveCSS('box-shadow', 'none');
      // Both boxes in one go, as the view may still move.
      const offset = await node.locator(shape).evaluate((element) => {
        const inner = element.getBoundingClientRect();
        const outer = element.closest('.f-node, .f-group')!.getBoundingClientRect();
        return [inner.x - outer.x, inner.y - outer.y];
      });
      expect(offset).toEqual([0, 0]);
    }
  };
  await expectBare();
  // The theme has rules of its own for a selected state.
  for (const [node, shape] of drawn) {
    if (shape === '.state-dot') {
      // Its middle is under the handle to draw a transition from.
      await node.locator(shape).click({ position: { x: 4, y: 4 } });
    } else {
      await node.locator('.name').first().click();
    }
    await expect(node).toHaveClass(/f-selected/);
    await expectBare();
  }
});

test('draw a choice with two guarded ways', async ({ page }) => {
  await openFile(
    page,
    'choice.uml.yaml',
    `kind: state-diagram
version: 1
name: Payment
states:
  - id: paid
    name: Paid
  - id: void
    name: Void
`,
  );
  await page.locator('[data-action="add-choice"]').click();
  // Its label also counts its warnings, until both ways are there.
  const choice = canvas(page).locator('.f-node[aria-label^="Choice"]');
  const close = () => page.getByRole('button', { name: 'Close', exact: true }).click();
  const field = canvas(page).getByRole('textbox', { name: 'Trigger [guard] / action' });

  for (const [name, guard] of [
    ['Paid', 'covered'],
    ['Void', 'else'],
  ] as const) {
    await close();
    await choice.hover();
    await drag(page, await middle(choice.locator('.cx-dot')), await middle(state(page, name)));
    const way = canvas(page).locator(
      `.f-connection[aria-label^="Transition from Choice to ${name}"]`,
    );
    await expect(way).toHaveCount(1);
    // The field opens by itself.
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('[]');
    // The cursor is between the brackets.
    await page.keyboard.type(guard);
    await page.keyboard.press('Enter');
    await expect(way).toHaveAttribute(
      'aria-label',
      `Transition from Choice to ${name}, [${guard}]`,
    );
  }
});

test('ends a transition at a state with others inside, or adds the next state', async ({
  page,
}) => {
  await openFile(
    page,
    'next.uml.yaml',
    `kind: state-diagram
version: 1
name: Next
states:
  - { id: active, name: Active }
  - { id: idle, name: Idle, parent: active, position: { x: 40, y: 80 } }
  - { id: busy, name: Busy, parent: active, position: { x: 300, y: 200 } }
  - { id: off, name: Off, position: { x: 560, y: 80 } }
`,
  );
  const off = state(page, 'Off');
  const menu = page.getByRole('menu', { name: 'Add the next state' });
  const text = canvas(page).getByRole('textbox', { name: 'Trigger [guard] / action' });

  // Let go on the heading, the transition ends at the state.
  const heading = await middle(groups(page).locator('.state-heading'));
  await off.hover();
  await drag(page, await middle(off.locator('.cx-dot')), heading);
  await expect(transitions(page)).toHaveAttribute('aria-label', 'Transition from Off to Active');
  await expect(menu).toHaveCount(0);
  await expect(text).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect(transitions(page)).toHaveCount(0);

  // So it does anywhere else inside it, where no state is.
  await middle(off);
  const inside = (await groups(page).boundingBox())!;
  await off.hover();
  await drag(page, await middle(off.locator('.cx-dot')), {
    x: inside.x + 20,
    y: inside.y + inside.height - 10,
  });
  await expect(transitions(page)).toHaveAttribute('aria-label', 'Transition from Off to Active');
  await expect(menu).toHaveCount(0);
  await expect(text).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect(transitions(page)).toHaveCount(0);

  // On the empty canvas below, the next state is added.
  await off.hover();
  const from = await middle(off.locator('.cx-dot'));
  await drag(page, from, { x: from.x, y: inside.y + inside.height + 60 });
  await expect(menu.getByRole('menuitem', { name: 'State' })).toBeFocused();
  await page.keyboard.press('Enter');
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.press('Enter');
  // Then the text of the transition, in the same step of undo.
  await expect(text).toBeFocused();
  await page.keyboard.type('start');
  await page.keyboard.press('Enter');
  await expect(transitions(page)).toHaveAttribute(
    'aria-label',
    'Transition from Off to State, start',
  );
  await page.keyboard.press('Control+z');
  await expect(transitions(page)).toHaveCount(0);
});
