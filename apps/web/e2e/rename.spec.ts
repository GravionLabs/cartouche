// Renaming with a double click, against real clicks: the layout, f-flow and its zoom get them first.

import type { Locator } from '@playwright/test';
import { expect, openFile, test } from './fixtures';

const CLASSES = `kind: class-diagram
version: 1
name: Orders
packages:
  - id: domain
    name: Domain
classes:
  - id: order
    name: Order
    package: domain
`;

const SEQUENCE = `kind: sequence-diagram
version: 1
name: Sign in
participants:
  - id: user
    name: User
    kind: actor
  - id: auth
    name: Auth
    kind: control
messages:
  - fragment: opt
    label: password is right
    messages:
      - id: welcome
        from: auth
        to: user
        text: welcome
        kind: reply
`;

test('rename in a class diagram with a double click', async ({ page }) => {
  await openFile(page, 'orders.uml.yaml', CLASSES);
  const canvas = page.locator('cx-class-canvas');
  const field = canvas.getByRole('textbox', { name: 'Name' });
  const name = canvas.locator('.name');
  const packageName = canvas.locator('.package-name');

  // A click selects only, and so does a click followed by a drag.
  await name.click();
  await expect(canvas.locator('.f-node.f-selected')).toHaveCount(1);
  const box = (await name.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 80, { steps: 10 });
  await page.mouse.up();
  await expect(field).toHaveCount(0);

  await name.dblclick();
  await expect(field).toBeFocused();
  // The name is selected: typing replaces it.
  await page.keyboard.type('Purchase');
  await page.keyboard.press('Enter');
  await expect(name).toHaveText('Purchase');

  await packageName.dblclick();
  await expect(field).toBeFocused();
  await page.keyboard.type('Core');
  await page.keyboard.press('Enter');
  await expect(packageName).toHaveText('Core');
  await page.locator('[data-action="undo"]').click();
  await expect(packageName).toHaveText('Domain');
});

test('change an attribute with a double click', async ({ page }) => {
  await openFile(
    page,
    'orders.uml.yaml',
    `${CLASSES}    attributes:
      - { visibility: "-", name: total, type: Money }
`,
  );
  const canvas = page.locator('cx-class-canvas');
  const field = canvas.getByRole('textbox', { name: 'Attribute' });
  const attribute = canvas.locator('.attributes li');
  const card = canvas.locator('.class-card');

  await attribute.dblclick();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('-total: Money');
  const height = (await card.boundingBox())!.height;
  await page.keyboard.type('total Money');
  await page.keyboard.press('Enter');
  await expect(canvas.getByRole('alert')).toContainText('no spaces');
  await field.fill('+sum: Cash');
  // The line takes no more room as a field than as text.
  expect((await card.boundingBox())!.height).toBeCloseTo(height, 0);
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  await expect(attribute).toContainText('sum: Cash');
  await page.locator('[data-action="undo"]').click();
  await expect(attribute).toContainText('total: Money');
});

test('edit the texts of a sequence diagram with a double click', async ({ page }) => {
  await openFile(page, 'sign-in.uml.yaml', SEQUENCE);
  const canvas = page.locator('cx-sequence-canvas');
  const field = canvas.locator('textarea.rename');

  // By their texts: f-flow sorts a selected node behind the others.
  for (const [selector, before, after] of [
    ['.head .name', 'User', 'Guest'],
    ['.message .text', 'welcome', 'hello'],
    ['.condition', '[password is right]', '[known]'],
  ] as const) {
    const texts = canvas.locator(selector);
    await texts.filter({ hasText: before }).dblclick();
    await expect(field).toBeFocused();
    await page.keyboard.type(after.replace(/^\[|\]$/g, ''));
    await page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await expect(texts.filter({ hasText: after })).toHaveCount(1);
  }

  await page.locator('[data-action="walkthrough"]').click();
  await canvas.locator('.head .name').filter({ hasText: 'Guest' }).dblclick();
  await expect(field).toHaveCount(0);
});

/** The names are there before the diagram is fitted, and Fit moves them: wait before aiming. */
async function fitted(canvas: Locator): Promise<void> {
  await expect(canvas.locator('f-canvas')).not.toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
}

for (const [kind, file, content, text] of [
  ['class', 'orders.uml.yaml', CLASSES, 'Order'],
  ['sequence', 'sign-in.uml.yaml', SEQUENCE, 'User'],
] as const) {
  test(`a drag that ends where it began does not rename: ${kind}`, async ({ page }) => {
    await openFile(page, file, content);
    const canvas = page.locator(`cx-${kind}-canvas`);
    const name = canvas.locator('.name', { hasText: text });
    await fitted(canvas);
    const box = (await name.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;

    await page.mouse.click(x, y);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.move(x + 120, y + 80, { steps: 10 });
    await page.mouse.move(x, y, { steps: 10 });
    await page.mouse.up({ clickCount: 2 });
    // The field would open only after this: without the wait, its absence says nothing.
    await page.waitForTimeout(500);

    await expect(canvas.getByRole('textbox', { name: 'Name' })).toHaveCount(0);
  });
}

const WIDE_CLASSES = `kind: class-diagram
version: 1
name: Wide
classes:
  - { id: left, name: Left, position: { x: 0, y: 200 } }
  - { id: right, name: Right, position: { x: 1400, y: 200 } }
`;

const WIDE_SEQUENCE = `kind: sequence-diagram
version: 1
name: Wide
participants:
  - { id: a, name: Alpha, kind: control }
  - { id: b, name: Bravo, kind: control }
  - { id: c, name: Charlie, kind: control }
  - { id: d, name: Delta, kind: control }
  - { id: e, name: Echo, kind: control }
  - { id: f, name: Foxtrot, kind: control }
  - { id: g, name: Golf, kind: control }
  - { id: h, name: Right, kind: control }
messages:
  - { id: go, from: a, to: h, text: go, kind: sync }
`;

// Below 800 px the inspector floats. Where the click opens it over the name. A person's two clicks leave it the time to do
// so, which `dblclick()` of Playwright does not. The canvas takes them for a double click only within
// 500 ms, so the test holds the clock of the page: how busy the machine is does not count.
for (const [kind, file, content] of [
  ['class', 'wide.uml.yaml', WIDE_CLASSES],
  ['sequence', 'wide.sequence.yaml', WIDE_SEQUENCE],
] as const) {
  for (const width of [640, 799]) {
    test(`a slow double click renames under the inspector: ${kind}, ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.clock.install();
      await openFile(page, file, content);
      const canvas = page.locator(`cx-${kind}-canvas`);
      const name = canvas.locator('.name', { hasText: 'Right' });
      const field = canvas.getByRole('textbox', { name: 'Name' });
      await fitted(canvas);
      const box = (await name.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;

      // From here on time passes only by `runFor`. The pause has to lie ahead of the clock.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
      await page.mouse.click(x, y);
      // Long enough to draw what the selection opens, short of the time of a double click.
      await page.clock.runFor(200);
      // It has opened over the name.
      const inspector = page.locator('cx-inspector-frame');
      await expect(inspector).toBeVisible();
      const panel = (await inspector.boundingBox())!;
      expect(x).toBeGreaterThan(panel.x);
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
      // The field opens and takes the focus some frames later.
      await page.clock.runFor(200);

      await expect(field).toBeFocused();
    });
  }
}

const RELATED = `kind: class-diagram
version: 1
name: Shop
classes:
  - { id: order, name: Order, position: { x: 0, y: 0 } }
  - { id: line, name: Line, position: { x: 500, y: 0 } }
  - { id: clock, name: Clock, position: { x: 0, y: 300 } }
relations:
  - { id: has, kind: composition, from: order, to: line, label: lines }
  - { id: reads, kind: dependency, from: order, to: clock }
`;

test('edit the label of a relation in place', async ({ page }) => {
  await openFile(page, 'shop.uml.yaml', RELATED);
  const canvas = page.locator('cx-class-canvas');
  const field = canvas.getByRole('textbox', { name: 'Label' });
  const labels = canvas.locator('.cx-line-text');
  await fitted(canvas);

  await labels.filter({ hasText: 'lines' }).dblclick();
  await expect(field).toBeFocused();
  // The label is selected: typing replaces it. The field stays while its relation gets selected.
  await page.keyboard.type('holds');
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  await expect(labels).toHaveText(['holds']);
  await expect(canvas.locator('f-connection.f-selected')).toHaveCount(1);

  // The focus is back in the diagram, where Enter and F2 edit the selected relation.
  for (const key of ['Enter', 'F2']) {
    await page.keyboard.press(key);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('holds');
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expect(canvas.locator('f-connection.f-selected')).toHaveCount(1);
  }

  await page.keyboard.press('Enter');
  // The field takes the focus after it is drawn: an earlier Delete would delete the relation.
  await expect(field).toBeFocused();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Enter');
  await expect(labels).toHaveCount(0);
  await page.locator('[data-action="undo"]').click();
  await expect(labels).toHaveText(['holds']);
});

test('give a relation without a label one', async ({ page }) => {
  await openFile(page, 'shop.uml.yaml', RELATED);
  const canvas = page.locator('cx-class-canvas');
  const field = canvas.getByRole('textbox', { name: 'Label' });
  await fitted(canvas);

  // Halfway down the line, where no text covers it.
  const line = canvas.locator('f-connection[id="reads"] .f-connection-selection');
  // The drawn line lies over the area that takes the click for it.
  await line.click({ force: true });
  await expect(canvas.locator('f-connection.f-selected')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(field).toBeFocused();
  // Nothing of the diagram lies over the field.
  await field.click();
  await page.keyboard.type('tells the time');
  await page.keyboard.press('Enter');

  await expect(canvas.locator('.cx-line-text', { hasText: 'tells the time' })).toBeVisible();
});

const STATES = `kind: state-diagram
version: 1
name: Door
states:
  - { id: open, name: Open, position: { x: 0, y: 0 } }
  - { id: closed, name: Closed, position: { x: 500, y: 0 } }
transitions:
  - { id: shut, from: open, to: closed, trigger: push }
`;

test('edit the text of a transition in place', async ({ page }) => {
  await openFile(page, 'door.uml.yaml', STATES);
  const canvas = page.locator('cx-state-canvas');
  const field = canvas.getByRole('textbox', { name: 'Trigger [guard] / action' });
  const labels = canvas.locator('.cx-line-text');
  await fitted(canvas);

  await labels.filter({ hasText: 'push' }).dblclick();
  await expect(field).toBeFocused();
  await page.keyboard.type('push [unlocked');
  await page.keyboard.press('Enter');
  // A line that cannot be read keeps the field, with what is wrong.
  await expect(field).toBeFocused();
  await expect(canvas.getByRole('alert')).toHaveText('The "]" after the guard is missing.');

  await page.keyboard.type(']');
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  await expect(labels).toHaveText(['push [unlocked]']);
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('push [unlocked]');
});

const FLOWS = `kind: activity-diagram
version: 1
name: Sign in
nodes:
  - { id: check, name: Check, position: { x: 0, y: 0 } }
  - { id: enter, name: Enter, position: { x: 500, y: 0 } }
flows:
  - { id: go, from: check, to: enter, guard: valid }
`;

test('edit the guard of a flow in place', async ({ page }) => {
  await openFile(page, 'sign-in.uml.yaml', FLOWS);
  const canvas = page.locator('cx-activity-canvas');
  const field = canvas.getByRole('textbox', { name: 'Guard' });
  const labels = canvas.locator('.cx-line-text');
  await fitted(canvas);

  await labels.filter({ hasText: '[valid]' }).dblclick();
  await expect(field).toHaveValue('valid');
  await page.keyboard.type('known');
  await page.keyboard.press('Enter');
  await expect(labels).toHaveText(['[known]']);
});
