import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { command, diagram, startVsCode, type VsCode } from './vscode';

/** One sample of each kind, with what its canvas is and a text the sample writes. */
const KINDS = [
  { kind: 'class', file: 'observer.uml.yaml', canvas: 'cx-class-canvas' },
  { kind: 'sequence', file: 'sign-in.uml.yaml', canvas: 'cx-sequence-canvas' },
];

let code: VsCode;

test.afterEach(async () => {
  // Every diagram of every test runs under the content security policy.
  expect(code.violations).toEqual([]);
  await code.close();
});

/** The key of VS Code for saving and undoing. */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const nameIn = (window: Page) => diagram(window).getByRole('textbox', { name: 'Diagram name' });
const dirtyTabs = (window: Page) => window.locator('.tabs-container .tab.dirty');

async function rename(window: Page, name: string): Promise<void> {
  await nameIn(window).fill(name);
  await nameIn(window).press('Enter');
}

const read = (file: string) => readFileSync(join(code.folder, file), 'utf8');

for (const { kind, file, canvas } of KINDS) {
  test(`opens a ${kind} diagram, changes, saves, undoes and follows the text`, async () => {
    code = await startVsCode(file);
    const { window } = code;
    const original = read(file);
    const title = /^name: (.*)$/m.exec(original)![1]!;

    await expect(diagram(window).locator(canvas)).toBeVisible();
    await expect(nameIn(window)).toHaveValue(title);
    await expect(diagram(window).locator('.error, .messages, .unreadable')).toHaveCount(0);
    // Opening changes nothing.
    await expect(dirtyTabs(window)).toHaveCount(0);

    await rename(window, 'Renamed');
    await expect(dirtyTabs(window)).toHaveCount(1);
    expect(read(file)).toBe(original);

    await window.keyboard.press(`${MOD}+s`);
    await expect(dirtyTabs(window)).toHaveCount(0);
    await expect.poll(() => read(file)).toContain('name: Renamed\n');

    // One change in the diagram is one undo step of VS Code.
    await window.keyboard.press(`${MOD}+z`);
    await expect(nameIn(window)).toHaveValue(title);
    await expect(dirtyTabs(window)).toHaveCount(1);
    await window.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y');
    await expect(nameIn(window)).toHaveValue('Renamed');
    await expect(dirtyTabs(window)).toHaveCount(0);

    // As git or a formatter would: the file changes on disk.
    writeFileSync(join(code.folder, file), original.replace(title, 'From disk'));
    await expect(nameIn(window)).toHaveValue('From disk');

    // And the text editor beside the diagram.
    await command(window, 'View: Split Editor Right');
    await command(window, 'View: Reopen Editor With Text Editor');
    const line = window.locator('.monaco-editor .view-line', { hasText: 'From disk' });
    await line.click();
    await window.keyboard.press('End');
    await window.keyboard.type(' and text');
    await expect(nameIn(window)).toHaveValue('From disk and text');
    await expect(diagram(window).locator('.messages')).toHaveCount(0);
  });
}

test('keeps a change when the tab is moved, closed and opened again', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();

  await rename(window, 'Moved');
  await command(window, 'View: Move Editor into Next Group');
  await expect(window.locator('.editor-group-container')).toHaveCount(1);
  await expect(nameIn(window)).toHaveValue('Moved');
  await expect(dirtyTabs(window)).toHaveCount(1);

  // Closed at once, before the pause after which a change is sent: it is not lost, VS Code asks.
  await rename(window, 'Closed at once');
  await window.locator('.tabs-container .tab.active .tab-actions .action-label').click();
  await window
    .locator('.monaco-dialog-box')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect.poll(() => read(file)).toContain('name: Closed at once\n');

  await command(window, 'View: Reopen Closed Editor');
  await expect(nameIn(window)).toHaveValue('Closed at once');
});

test('shows what cannot be read, and the diagram again once it can', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();
  const original = read(file);

  writeFileSync(join(code.folder, file), `${original}  - [\n`);
  await expect(diagram(window).locator('.unreadable')).toContainText('Line');
  writeFileSync(join(code.folder, file), original);
  await expect(diagram(window).locator('cx-class-canvas')).toBeVisible();
  await expect(dirtyTabs(window)).toHaveCount(0);

  // The source panel is the other editor that adds styles at run time.
  await diagram(window).locator('.source-toggle').click();
  await expect(diagram(window).locator('.cm-gutters')).toBeVisible();
  await expect(diagram(window).locator('.cm-gutters')).toHaveCSS('border-right-style', 'solid');
});
