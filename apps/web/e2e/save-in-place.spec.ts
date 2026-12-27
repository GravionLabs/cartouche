// The path of Chrome and Edge: a file is opened and saved in place through the File System Access
// API. The dialogs of the pickers cannot be answered by a test, so they are replaced by ones that
// give handles of the origin private file system; everything behind the handle is the browser's own.

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ pickers: true });

const FILE = 'shop.uml.yaml';
const CONTENT = `kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
`;

const classes = (page: Page) => page.locator('cx-class-canvas .f-node');

/** Writes a file, as the app or another program would. */
async function writeFile(page: Page, name: string, content: string): Promise<void> {
  await page.evaluate(
    async ([name, content]) => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
    },
    [name, content] as const,
  );
}

function readFile(page: Page, name: string): Promise<string> {
  return page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    return (await (await root.getFileHandle(name)).getFile()).text();
  }, name);
}

/** The open picker chooses `opened`, the save picker a new file of the name `savedAs`. */
async function choose(page: Page, opened: string, savedAs?: string): Promise<void> {
  await page.evaluate(
    ([opened, savedAs]) => {
      const file = async (name: string, create: boolean) =>
        (await navigator.storage.getDirectory()).getFileHandle(name, { create });
      Object.assign(window, {
        showOpenFilePicker: async () => [await file(opened!, false)],
        showSaveFilePicker: async () => {
          if (savedAs === null) throw new Error('No file to save as was expected.');
          return file(savedAs, true);
        },
      });
    },
    [opened, savedAs ?? null] as const,
  );
}

async function openShop(page: Page, savedAs?: string): Promise<void> {
  await writeFile(page, FILE, CONTENT);
  await choose(page, FILE, savedAs);
  await page.locator('[data-file="open"]').first().click();
  await expect(classes(page)).toHaveCount(1);
}

async function addClass(page: Page): Promise<void> {
  const before = await classes(page).count();
  await page.locator('[data-action="add-class"]').click();
  await expect(classes(page)).toHaveCount(before + 1);
}

test('a save writes into the file that was opened', async ({ page }) => {
  await openShop(page);
  await addClass(page);
  await page.keyboard.press('Control+s');

  // A read throws while the save replaces the file; toPass tries again, expect.poll would not.
  await expect(async () => expect(await readFile(page, FILE)).toContain('name: Class')).toPass();
  expect(await readFile(page, FILE)).toContain('name: Order');
});

test('a save reports a file that changed outside instead of overwriting it', async ({ page }) => {
  await openShop(page);
  await addClass(page);
  const outside = CONTENT.replace('name: Order', 'name: Invoice');
  await writeFile(page, FILE, outside);
  await page.keyboard.press('Control+s');

  const question = page.getByRole('dialog', { name: 'File changed on disk' });
  await expect(question).toContainText(`"${FILE}" has changed on disk`);
  expect(await readFile(page, FILE)).toBe(outside);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  expect(await readFile(page, FILE)).toBe(outside);
});

test('Save as writes to a new file, which the next save writes into', async ({ page }) => {
  const copy = 'copy.uml.yaml';
  await openShop(page, copy);
  await addClass(page);
  await page.keyboard.press('Control+Shift+S');

  await expect(page.getByRole('tab')).toHaveText(/copy\.uml\.yaml/);
  expect(await readFile(page, copy)).toContain('name: Class');
  expect(await readFile(page, FILE)).toBe(CONTENT);

  const first = await readFile(page, copy);
  await addClass(page);
  await page.keyboard.press('Control+s');
  await expect(async () => expect(await readFile(page, copy)).not.toBe(first)).toPass();
  expect(await readFile(page, FILE)).toBe(CONTENT);
});
