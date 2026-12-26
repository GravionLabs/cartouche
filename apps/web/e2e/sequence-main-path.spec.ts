// The main path of a sequence diagram: draw it from an empty one, save it and open it again.

import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { expect, newDiagram, openFile, test } from './fixtures';

const canvas = (page: Page) => page.locator('cx-sequence-canvas');
const names = (page: Page) => canvas(page).locator('.head .name');
const head = (page: Page, name: string) => names(page).getByText(name, { exact: true });
const messages = (page: Page) => canvas(page).locator('.message .text');
const fragment = (page: Page) => canvas(page).locator('.operator');
const note = (page: Page) => canvas(page).locator('.note-text');

/** Adds a participant, which is selected then, and gives it a name. */
async function addParticipant(page: Page, name: string): Promise<void> {
  const before = await names(page).count();
  await page.locator('[data-action="add-participant"]').click();
  await expect(names(page)).toHaveCount(before + 1);
  await page.keyboard.press('F2');
  const field = canvas(page).getByRole('textbox', { name: 'Name' });
  await field.fill(name);
  await field.press('Enter');
  await expect(head(page, name)).toBeVisible();
}

/** The middle of an element, once it stays where it is: the view is fitted with an animation. */
async function middle(locator: Locator): Promise<{ x: number; y: number }> {
  await locator.click({ trial: true });
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Draws a message with the pointer from one lifeline to another; its text is typed after. */
async function drawMessage(page: Page, from: number, to: number, text: string): Promise<void> {
  const lifelines = canvas(page).locator('.lifeline-hit');
  const start = await middle(lifelines.nth(from));
  const end = await middle(lifelines.nth(to));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();

  const form = canvas(page).getByRole('form', { name: 'New message' });
  // The drag says who sends and who receives.
  await expect(form.locator('select[name="from"] option:checked')).toHaveText('Customer');
  await expect(form.locator('select[name="to"] option:checked')).toHaveText('Shop');
  const field = form.getByRole('textbox', { name: 'Message text' });
  await field.fill(text);
  await field.press('Enter');
}

async function save(page: Page): Promise<{ name: string; content: string }> {
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const file = await download;
  return { name: file.suggestedFilename(), content: await readFile(await file.path(), 'utf8') };
}

async function expectDrawn(page: Page): Promise<void> {
  await expect(names(page)).toHaveText(['Customer', 'Shop']);
  await expect(messages(page)).toHaveText(['order']);
  await expect(fragment(page)).toHaveText('opt');
  await expect(note(page)).toHaveText('Stock is checked');
}

test('draw a sequence diagram from an empty one, save it and open it again', async ({ page }) => {
  await newDiagram(page, 'Sequence diagram');
  await expect(
    canvas(page).getByText('This sequence diagram has no participants yet.'),
  ).toBeVisible();

  await addParticipant(page, 'Customer');
  await addParticipant(page, 'Shop');

  await drawMessage(page, 0, 1, 'order');
  await expect(messages(page)).toHaveText(['order']);

  // The new message is selected.
  await canvas(page).locator('[data-wrap="opt"]').click();
  await expect(fragment(page)).toHaveText('opt');

  await head(page, 'Shop').click();
  const text = canvas(page).getByRole('textbox', { name: 'Note text' });
  await text.fill('Stock is checked');
  await canvas(page).getByRole('button', { name: 'Add note' }).click();
  await expectDrawn(page);

  const saved = await save(page);
  expect(saved.name).toMatch(/\.uml\.yaml$/);
  // The message goes from the first participant to the second, inside the fragment.
  expect(saved.content).toMatch(
    /- fragment: opt\n\s+messages:\n\s+- id: \S+\n\s+from: participant-1\n\s+to: participant-2\n\s+text: order\n/,
  );
  expect(saved.content).toMatch(/notes:\n\s+- on: participant-2\n\s+text: Stock is checked\n/);

  // A fresh page, so that nothing is left of the diagram but the file.
  await page.reload();
  await openFile(page, saved.name, saved.content);
  await expectDrawn(page);
  expect((await save(page)).content).toBe(saved.content);
});
