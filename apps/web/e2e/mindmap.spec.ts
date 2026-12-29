// A mind map against real clicks and keys: make, add, rename, move, delete, save and open.

import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, openFile, test, newDiagram, newDiagramByKeyboard } from './fixtures';

const canvas = (page: Page) => page.locator('cx-mindmap-canvas');
const topics = (page: Page) => canvas(page).locator('.f-node');
const topic = (page: Page, name: string) =>
  topics(page).filter({ has: page.locator('.text', { hasText: new RegExp(`^${name}$`) }) });
const lines = (page: Page) => canvas(page).locator('.f-connection[aria-label^="Branch"]');

/** Types the name of the node whose field is open. */
async function name(page: Page, text: string): Promise<void> {
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await field.fill(text);
  await field.press('Enter');
  await expect(topic(page, text)).toBeVisible();
}

test('new, add, rename, delete, save and open a mind map', async ({ page }) => {
  await newDiagram(page, 'Mind map');
  await expect(topics(page)).toHaveCount(1);
  await topics(page).click();
  await expect(canvas(page).getByRole('button', { name: 'Add sibling' })).toHaveCount(0);
  const panel = page.locator('cx-inspector-panel');
  await expect(panel.getByRole('textbox', { name: 'Text' })).toBeVisible();
  await expect(panel.getByText('Nothing is selected.')).toBeHidden();

  await canvas(page).getByRole('button', { name: 'Add child' }).click();
  await name(page, 'Docs');
  await canvas(page).getByRole('button', { name: 'Add sibling' }).click();
  await name(page, 'Tests');
  await expect(lines(page)).toHaveCount(2);

  // A node has no place of its own: dropped away from the others, or moved with the keyboard's
  // Space, it is where it was. The view may pan, so it is measured from the root.
  const node = topic(page, 'Tests');
  const offset = async () => {
    const [root, box] = [await topics(page).first().boundingBox(), await node.boundingBox()];
    return { x: Math.round(box!.x - root!.x), y: Math.round(box!.y - root!.y) };
  };
  const before = await offset();
  const box = (await node.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(offset).toEqual(before);
  await canvas(page).locator('f-flow').focus();
  for (const key of ['Space', 'ArrowRight', 'ArrowRight', 'Space']) await page.keyboard.press(key);
  await expect.poll(offset).toEqual(before);

  await topic(page, 'Docs').locator('.text').dblclick();
  await name(page, 'Manual');

  await topic(page, 'Manual').click();
  await page.keyboard.press('Delete');
  await expect(topics(page)).toHaveCount(2);

  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.mindmap\.yaml$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content).toContain('kind: mindmap');
  expect(content).toContain('text: Tests');
  expect(content).not.toContain('Manual');

  await openFile(page, 'again.mindmap.yaml', content);
  await expect(page.getByRole('tab')).toHaveCount(2);
  await expect(topics(page)).toHaveCount(2);

  const dropped = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'dropped.mindmap.yaml'));
    return data;
  }, content);
  await canvas(page).dispatchEvent('dragover', { dataTransfer: dropped });
  await canvas(page).dispatchEvent('drop', { dataTransfer: dropped });
  await expect(page.getByRole('tab')).toHaveCount(3);
});

test('source panel, minimap, SVG export and drafts work for a mind map', async ({ page }) => {
  // The browser asks before a page with unsaved changes is left.
  page.on('dialog', (dialog) => void dialog.accept());
  await newDiagram(page, 'Mind map');
  await topics(page).click();
  await canvas(page).getByRole('button', { name: 'Add child' }).click();
  await name(page, 'Docs');
  await expect(canvas(page).locator('f-minimap')).toBeVisible();

  await page.getByRole('button', { name: 'Source', exact: true }).click();
  const source = page.locator('cx-source-panel');
  await expect(source.locator('.cm-content')).toContainText('text: Docs');
  await source.locator('.cm-line', { hasText: 'text: Docs' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' and guides');
  await expect(topic(page, 'Docs and guides')).toBeVisible();

  await page.locator('[data-action="export"]').click();
  const started = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Download .*\.svg$/ }).click();
  const svg = await readFile(await (await started).path(), 'utf8');
  expect(svg).toContain('Docs and guides');

  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.startsWith('cartouche-draft:'))
          .map((key) => localStorage.getItem(key))
          .join(),
      ),
    )
    .toContain('Docs and guides');
  await page.reload();
  await expect(topic(page, 'Docs and guides')).toBeVisible();
});

test('types a mind map without the mouse', async ({ page }) => {
  await newDiagramByKeyboard(page, 'Mind map');
  const flow = canvas(page).locator('f-flow');
  await flow.focus();
  const selected = canvas(page).locator('.f-node.f-selected .text');

  // An arrow selects the central topic, from where the map is typed.
  await page.keyboard.press('ArrowRight');
  await expect(selected).toHaveCount(1);
  await page.keyboard.press('Tab');
  await name(page, 'Docs');
  await expect(flow).toBeFocused();
  await page.keyboard.press('Tab');
  await name(page, 'Guide');
  await page.keyboard.press('Enter');
  await name(page, 'Reference');

  // Escape on a new node takes it away again.
  await page.keyboard.press('Enter');
  await expect(topics(page)).toHaveCount(5);
  await expect(canvas(page).getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(topics(page)).toHaveCount(4);
  await expect(selected).toHaveText('Reference');

  await page.keyboard.press('ArrowUp');
  await expect(selected).toHaveText('Guide');
  await page.keyboard.press('ArrowLeft');
  await expect(selected).toHaveText('Docs');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  await expect(topics(page)).toHaveCount(3);
  await expect(selected).toHaveCount(1);

  // With nothing selected, Tab leaves the diagram.
  await page.keyboard.press('Escape');
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(flow).not.toBeFocused();
  await expect(topics(page)).toHaveCount(3);
});

test('a branch is moved by dragging it onto another node', async ({ page }) => {
  await newDiagram(page, 'Mind map');
  await topics(page).click();
  await canvas(page).getByRole('button', { name: 'Add child' }).click();
  await name(page, 'Docs');
  await canvas(page).getByRole('button', { name: 'Add child' }).click();
  await name(page, 'Guide');
  await topics(page).first().click();
  await canvas(page).getByRole('button', { name: 'Add child' }).click();
  await name(page, 'Tests');
  await expect(lines(page)).toHaveCount(3);
  const branch = (from: string, to: string) =>
    canvas(page).locator(`.f-connection[aria-label="Branch from ${from} to ${to}"]`);

  const middle = async (title: string) => {
    const box = (await topic(page, title).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const dragDocsToTests = async () => {
    await page.mouse.move(...(await middle('Docs')));
    await page.mouse.down();
    await page.mouse.move(...(await middle('Tests')), { steps: 10 });
    await expect(topic(page, 'Tests').locator('.topic-card')).toHaveClass(/drop-on/);
  };

  await dragDocsToTests();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(branch('Tests', 'Docs')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(3);

  await dragDocsToTests();
  await page.mouse.up();
  await expect(branch('Tests', 'Docs')).toHaveCount(1);
  await expect(branch('Docs', 'Guide')).toHaveCount(1);
  await expect(canvas(page).locator('.f-node.f-selected .text')).toHaveText('Docs');
  await expect(topic(page, 'Docs')).toBeInViewport();

  await page.keyboard.press('Control+z');
  await expect(branch('Tests', 'Docs')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(3);
});
