// A use case diagram against real clicks: make, rename, move a system with its use cases, delete a
// relation, save and open.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename, save and open a use case diagram', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  const nodes = canvas.locator('.f-node');
  await newDiagram(page, 'Use case diagram');
  await canvas.getByRole('button', { name: 'Add use case' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Pay');
  await field.press('Enter');
  await page.locator('[data-action="add-actor"]').click();
  await page.locator('[data-action="add-system"]').click();
  // An empty system is a group too.
  await expect(nodes).toHaveCount(2);
  await expect(canvas.locator('.f-group')).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: use-case-diagram');
  expect(content).toContain('name: Pay');

  await openFile(page, 'again.uml.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(nodes).toHaveCount(2);
  await expect(canvas.locator('.f-group')).toHaveCount(1);
});

test('move a system with its use cases and delete a relation', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'shop.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
`,
  );
  const useCase = canvas.locator('.f-node[aria-label="Use case Order"]');
  await middle(useCase);
  const before = (await useCase.boundingBox())!;

  // By its heading, not by the use case inside it.
  const heading = await middle(canvas.locator('.f-group .element-system > .name'));
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(heading.x, heading.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await useCase.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  const relation = canvas.locator(
    '.f-connection[aria-label^="Association from Customer to Order"]',
  );
  await expect(relation).toHaveCount(1);
  await relation.focus();
  await page.keyboard.press('Delete');
  await expect(relation).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(relation).toHaveCount(1);
});

test('an empty system hides neither a use case nor a line on it', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'covered.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 100 }
  - id: order
    name: Order
    position: { x: 260, y: 130 }
  - id: pay
    name: Pay
    position: { x: 600, y: 130 }
  - id: empty
    type: system
    name: Empty
    position: { x: 220, y: 80 }
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: pays
    kind: association
    from: customer
    to: pay
`,
  );
  const useCase = canvas.locator('.f-node[aria-label="Use case Order"]');
  // A trial click fails where something else lies over the middle of the element.
  await useCase.click({ trial: true });

  // The line to `Pay` is what lies on top where it crosses the system.
  const system = canvas.locator('.f-group[aria-label="System Empty"]');
  await middle(system.locator('.name'));
  const line = canvas.locator('.f-connection[aria-label^="Association from Customer to Pay"]');
  const onTop = await line.evaluate((connection) => {
    const frame = document.querySelector('cx-use-case-canvas .element-system')!;
    const { left, right } = frame.getBoundingClientRect();
    return [...connection.querySelectorAll('path')].some((path) => {
      const length = path.getTotalLength();
      const matrix = path.getScreenCTM()!;
      for (let at = 0; at <= length; at += 2) {
        const point = path.getPointAtLength(at).matrixTransform(matrix);
        if (point.x < left + 4 || point.x > right - 4) continue;
        if (connection.contains(document.elementFromPoint(point.x, point.y))) return true;
      }
      return false;
    });
  });
  expect(onTop).toBe(true);
});

test('draw relations between elements and move an end', async ({ page }) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'draw.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Draw
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 0 }
  - id: guest
    type: actor
    name: Guest
    position: { x: 0, y: 220 }
  - id: order
    name: Order
    position: { x: 300, y: 0 }
  - id: pay
    name: Pay
    position: { x: 300, y: 220 }
  - id: empty
    type: system
    name: Empty
    position: { x: 600, y: 0 }
  - id: ship
    name: Ship
    position: { x: 640, y: 60 }
`,
  );
  const node = (label: string) => canvas.locator(`.f-node[aria-label^="${label}"]`);
  const system = canvas.locator('.f-group[aria-label="System Empty"]');
  const relation = (label: string) => canvas.locator(`.f-connection[aria-label^="${label}"]`);
  const spoken = canvas.locator('.announcement');
  const drag = async (start: { x: number; y: number }, end: { x: number; y: number }) => {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 10 });
    await page.mouse.up();
  };
  const draw = async (from: Locator, to: Locator) => {
    // A click beside everything: the selected element has a panel over the canvas.
    await page.keyboard.press('Escape');
    await from.hover();
    await drag(await middle(from.locator(':scope > .cx-dot')), await middle(to));
  };

  // From the use case: the association still leads from the actor.
  await draw(node('Use case Order'), node('Actor Customer'));
  await expect(relation('Association from Customer to Order')).toHaveCount(1);
  await draw(node('Actor Guest'), node('Actor Customer'));
  await expect(relation('Generalization from Guest to Customer')).toHaveCount(1);
  await expect(page.locator('cx-relation-choice')).toHaveCount(0);

  await draw(node('Use case Order'), node('Use case Pay'));
  // The choice opens a moment after the mouse is released: Escape is for the choice.
  await expect(page.getByRole('button', { name: /Order includes Pay/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('cx-relation-choice')).toHaveCount(0);
  await expect(canvas.locator('.f-connection[aria-label]')).toHaveCount(2);

  // With the keyboard: the second kind.
  await draw(node('Use case Order'), node('Use case Pay'));
  await expect(page.getByRole('button', { name: /Order includes Pay/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(relation('Extend from Order to Pay')).toHaveCount(1);

  // The middle of an empty system, below its heading; a use case on it still takes a line.
  await draw(node('Actor Customer'), system);
  await expect(spoken).toHaveText(/between Customer and Empty: a system has no relations/);
  await expect(canvas.locator('.f-connection[aria-label]')).toHaveCount(3);
  await draw(node('Actor Customer'), node('Use case Ship'));
  await expect(relation('Association from Customer to Ship')).toHaveCount(1);

  // The end of this association, still selected, is dragged to the other use case and back.
  await drag(
    await middle(canvas.locator('.f-connection.f-selected circle[f-connection-drag-handle-end]')),
    await middle(node('Use case Pay')),
  );
  await expect(relation('Association from Customer to Pay')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(relation('Association from Customer to Ship')).toHaveCount(1);

  await expect(canvas.locator('cx-relation-legend li')).toHaveCount(4);
});

test('drop a use case into a system and out again, and give a drag up with Escape', async ({
  page,
}) => {
  const canvas = page.locator('cx-use-case-canvas');
  await openFile(
    page,
    'drop.uml.yaml',
    `kind: use-case-diagram
version: 1
name: Drop
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 100 }
  - id: box
    type: system
    name: Box
    position: { x: 160, y: 60 }
  - id: order
    name: Order
    position: { x: 520, y: 100 }
relations:
  - id: orders
    kind: association
    from: customer
    to: order
`,
  );
  const useCase = canvas.locator('.f-node[aria-label="Use case Order"]');
  const system = canvas.locator('.f-group[aria-label^="System Box"]');
  const full = canvas.locator('.f-group[aria-label="System Box, with use cases inside"]');
  const relation = canvas.locator(
    '.f-connection[aria-label^="Association from Customer to Order"]',
  );
  const marked = canvas.locator('.drop-target');
  const spoken = canvas.locator('.announcement');
  const over = async (to: { x: number; y: number }) => {
    const at = await middle(useCase);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
  };
  await middle(useCase);
  const start = (await useCase.boundingBox())!;

  await over(await middle(system));
  await expect(marked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(marked).toHaveCount(0);
  await page.mouse.up();
  await expect(full).toHaveCount(0);
  await expect.poll(async () => (await useCase.boundingBox())!.x).toBeCloseTo(start.x, 0);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  await over(await middle(system));
  await page.mouse.up();
  await expect(full).toHaveCount(1);
  await expect(spoken).toHaveText('Order moved into Box');
  await expect(marked).toHaveCount(0);
  await expect(relation).toHaveCount(1);

  // Far below the system.
  const inside = await middle(useCase);
  await over({ x: inside.x, y: inside.y + 250 });
  await page.mouse.up();
  await expect(full).toHaveCount(0);
  await expect(spoken).toHaveText('Order moved out of Box');
  await expect(relation).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(full).toHaveCount(1);
});
