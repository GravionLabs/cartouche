// A deployment diagram against real clicks: make, add, rename, move a node with what is inside,
// drop an element into a node and out again, delete a relation, save, drop a file and get the draft back after a reload.

import { readFile } from 'node:fs/promises';
import type { Locator } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

const SHOP = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: server
    name: Server
    stereotype: device
  - id: orders
    type: artifact
    name: orders.jar
    parent: server
    position: { x: 40, y: 80 }
  - id: database
    name: Database
    position: { x: 420, y: 40 }
relations:
  - id: stores
    kind: communication-path
    from: server
    to: database
    label: TCP
`;

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('new, add, rename and save a deployment diagram', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  const nodes = canvas.locator('.f-node');
  await newDiagram(page, 'Deployment diagram');
  await canvas.getByRole('button', { name: 'Add node' }).click();
  await expect(nodes).toHaveCount(1);
  await nodes.locator('.name').dblclick();
  const field = canvas.getByRole('textbox', { name: 'Name' });
  // The whole name is selected, so that typing replaces it.
  await expect(field).toBeFocused();
  await page.keyboard.type('Gateway');
  await field.press('Enter');
  await page.locator('[data-action="add-artifact"]').click();
  await expect(nodes).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.uml\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: deployment-diagram');
  expect(content).toContain('name: Gateway');
  expect(content).toContain('type: artifact');
});

test('open, move a node with what is inside, delete a relation and undo', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  await openFile(page, 'shop.uml.yaml', SHOP);
  const orders = canvas.locator('.f-node[aria-label="Artifact orders.jar"]');
  await middle(orders);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);
  const before = (await orders.boundingBox())!;

  // By its heading, not by the artifact inside it.
  const heading = await middle(canvas.locator('.f-group .heading'));
  await page.mouse.move(heading.x, heading.y);
  await page.mouse.down();
  await page.mouse.move(heading.x, heading.y + 120, { steps: 10 });
  await page.mouse.up();
  await expect.poll(async () => (await orders.boundingBox())!.y).toBeGreaterThan(before.y + 80);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(1);

  const relation = canvas.locator('.f-connection[aria-label^="Communication path from Server"]');
  await expect(relation).toHaveCount(1);
  await relation.focus();
  await page.keyboard.press('Delete');
  await expect(relation).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(relation).toHaveCount(1);

  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.locator('cx-source-panel .cm-content')).toContainText('deployment-diagram');
});

test('a dropped file opens, and a change is there again after a reload', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  const data = await page.evaluateHandle((content) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([content], 'shop.uml.yaml', { type: 'text/yaml' }));
    return transfer;
  }, SHOP);
  for (const type of ['dragenter', 'dragover', 'drop']) {
    await page.locator('body').dispatchEvent(type, { dataTransfer: data });
  }
  await expect(canvas.locator('.f-node')).toHaveCount(2);

  await page.locator('[data-action="add-node"]').click();
  await expect(canvas.locator('.f-node')).toHaveCount(3);
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage).some(
          ([key, value]) => key.startsWith('cartouche-draft:') && value.includes('Node'),
        ),
      ),
    )
    .toBe(true);
  // The browser asks before a page with unsaved changes is left.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(canvas.locator('.f-node')).toHaveCount(3);
});

test('draw relations between elements and move an end', async ({ page }) => {
  const canvas = page.locator('cx-deployment-canvas');
  await openFile(
    page,
    'draw.uml.yaml',
    `kind: deployment-diagram
version: 1
name: Draw
elements:
  - id: server
    name: Server
  - id: orders
    type: artifact
    name: orders.jar
    parent: server
    position: { x: 40, y: 80 }
  - id: database
    name: Database
    position: { x: 420, y: 40 }
  - id: notes
    type: artifact
    name: notes.txt
    position: { x: 40, y: 320 }
`,
  );
  const node = (label: string) => canvas.locator(`.f-node[aria-label^="${label}"]`);
  const relation = (label: string) => canvas.locator(`.f-connection[aria-label^="${label}"]`);
  const group = canvas.locator('.f-group');
  const groupDot = async () => {
    await group.locator('.heading').hover();
    return middle(group.locator(':scope > .cx-dot'));
  };
  const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
  };
  const draw = async (from: Locator, to: Locator) => {
    // A click beside everything: the selected element has a panel over the canvas.
    await page.keyboard.press('Escape');
    await from.hover();
    await drag(await middle(from.locator(':scope > .cx-dot')), await middle(to));
    await page.mouse.up();
  };

  // Given up with Escape: nothing changes.
  await drag(await groupDot(), await middle(node('Node Database')));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(canvas.locator('.f-connection[aria-label]')).toHaveCount(0);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  // From a node with others inside, without a question.
  await drag(await groupDot(), await middle(node('Node Database')));
  await page.mouse.up();
  await expect(relation('Communication path from Server to Database')).toHaveCount(1);

  // The end of the path, still selected, is not taken by an artifact.
  const path = relation('Communication path from Server to Database');
  const handle = canvas.locator('.f-connection.f-selected circle[f-connection-drag-handle-end]');
  await drag(await middle(handle), await middle(node('Artifact notes.txt')));
  await page.mouse.up();
  await expect(canvas.getByRole('status')).toContainText(
    'Communication path cannot lead from Server to notes.txt',
  );
  await expect(path).toHaveCount(1);

  // A node and an artifact cannot be related.
  await draw(node('Node Database'), node('Artifact notes.txt'));
  await expect(canvas.getByRole('status')).toContainText(
    'No relation between Database and notes.txt',
  );
  await expect(canvas.locator('.f-connection[aria-label]')).toHaveCount(1);

  // From an element inside to the outside.
  await draw(node('Artifact orders.jar'), node('Artifact notes.txt'));
  await expect(relation('Dependency from orders.jar to notes.txt')).toHaveCount(1);
  await expect(canvas.locator('cx-relation-legend li')).toHaveCount(2);

  await page.keyboard.press('Control+z');
  await expect(relation('Dependency from orders.jar to notes.txt')).toHaveCount(0);
  await expect(path).toHaveCount(1);
});

test('drop an artifact into a node and out again, and give a drag up with Escape', async ({
  page,
}) => {
  const canvas = page.locator('cx-deployment-canvas');
  await openFile(
    page,
    'drop.uml.yaml',
    `kind: deployment-diagram
version: 1
name: Drop
elements:
  - id: server
    name: Server
    position: { x: 40, y: 80 }
  - id: app
    type: artifact
    name: app.jar
    position: { x: 360, y: 80 }
  - id: conf
    type: artifact
    name: app.yaml
    position: { x: 360, y: 280 }
relations:
  - id: reads
    kind: depends-on
    from: app
    to: conf
`,
  );
  const app = canvas.locator('.f-node[aria-label="Artifact app.jar"]');
  const server = canvas.locator('.f-node[aria-label="Node Server"]');
  const group = canvas.locator('.f-group');
  const relations = canvas.locator('.f-connection[aria-label^="Dependency from app.jar"]');
  const marked = canvas.locator('.drop-target');
  const over = async (to: { x: number; y: number }) => {
    const at = await middle(app);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
  };
  await middle(app);
  const start = (await app.boundingBox())!;

  await over(await middle(server));
  await expect(marked).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(marked).toHaveCount(0);
  await page.mouse.up();
  await expect(group).toHaveCount(0);
  await expect.poll(async () => (await app.boundingBox())!.x).toBeCloseTo(start.x, 0);
  await expect(page.locator('.hx-tab-bar-tab-modified')).toHaveCount(0);

  await over(await middle(server));
  await page.mouse.up();
  await expect(group).toHaveAttribute('aria-label', /^Node Server/);
  await expect(canvas.getByRole('status')).toHaveText('app.jar moved into Server');
  await expect(relations).toHaveCount(1);

  // Below the node, outside.
  const frame = (await group.boundingBox())!;
  await over({ x: frame.x + frame.width / 2, y: frame.y + frame.height + 80 });
  await page.mouse.up();
  await expect(group).toHaveCount(0);
  await expect(canvas.getByRole('status')).toHaveText('app.jar moved out of Server');
  await expect(relations).toHaveCount(1);

  await page.keyboard.press('Control+z');
  await expect(group).toHaveCount(1);
});
