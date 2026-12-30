import { expect, test, type Page } from '@playwright/test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { command, diagram, scrollTo, startVsCode, type VsCode } from './vscode';

const FILE = 'observer.uml.yaml';
/** The dialogs of VS Code inside its window, where they can be driven. */
const DIALOGS = { 'files.simpleDialog.enable': true };

let code: VsCode | undefined;

test.afterEach(async () => {
  // Forgotten first: a test whose start fails must not close the VS Code of the one before.
  const started = code;
  code = undefined;
  await started?.close();
  expect(started?.violations ?? []).toEqual([]);
});

const read = (file: string) => readFileSync(join(code!.folder, file), 'utf8');
const nameIn = (window: Page) => diagram(window).getByRole('textbox', { name: 'Diagram name' });
const tabs = (window: Page) => window.locator('.tabs-container .tab');
const textOf = (window: Page) => window.locator('.monaco-editor .view-lines');
const problems = (window: Page) => window.locator('.markers-panel .monaco-list-row');
const quickInput = (window: Page) => window.locator('.quick-input-widget input');
const action = (window: Page, name: string) =>
  window.locator('.editor-actions').getByRole('button', { name });

/** Opens another file of the folder. */
async function open(window: Page, file: string): Promise<void> {
  await window.locator('.explorer-viewlet').getByRole('treeitem', { name: file }).dblclick();
}

async function pick(window: Page, label: string): Promise<void> {
  // The whole label: a row the command palette leaves behind, as "Class Diagram from Code…" beside
  // "New Diagram", is used again by the next picker, and a click on it would pick what it then shows.
  await window
    .locator('.quick-input-list .monaco-list-row')
    .filter({ has: window.locator('.label-name', { hasText: new RegExp(`^${label}$`) }) })
    .first()
    .click();
}

/** Names a file in the dialog for opening or saving. */
async function enterPath(window: Page, path: string): Promise<void> {
  await expect(quickInput(window)).toHaveValue(/[\\/]/);
  await quickInput(window).fill(path);
  await quickInput(window).press('Enter');
}

test('lists what is wrong with the text, until it is fixed, closed or deleted', async () => {
  code = await startVsCode(FILE, { ...DIALOGS, 'cartouche.defaultView': 'text' });
  const { window } = code;
  // The setting: the text opens first.
  await expect(textOf(window)).toBeVisible();
  await expect(window.locator('iframe.webview')).toHaveCount(0);
  const original = read(FILE);
  await command(window, 'Problems: Focus on Problems View');
  await expect(problems(window)).toHaveCount(0);

  // The list is not closed: the reader notices where the text ends.
  const broken = `${original}  - [\n`;
  const line = broken.split('\n').length;
  writeFileSync(join(code!.folder, FILE), broken);
  await expect(problems(window).filter({ hasText: `[Ln ${line}` })).toHaveCount(1);
  writeFileSync(join(code!.folder, FILE), original);
  await expect(problems(window)).toHaveCount(0);

  // Typed, a finding of the kind: listed after a pause, without saving.
  await textOf(window).locator('.view-line').first().click();
  await window.keyboard.press('Control+End');
  await window.keyboard.insertText('  - { id: lost, kind: association, from: nobody, to: nobody }');
  await expect(problems(window).filter({ hasText: 'unknown class "nobody"' })).toHaveCount(2);
  await command(window, 'File: Revert File');
  await expect(problems(window)).toHaveCount(0);

  writeFileSync(join(code!.folder, FILE), broken);
  await expect(problems(window)).not.toHaveCount(0);
  await command(window, 'View: Close All Editors');
  await expect(problems(window)).toHaveCount(0);

  await open(window, FILE);
  await expect(problems(window)).not.toHaveCount(0);
  unlinkSync(join(code!.folder, FILE));
  await expect(problems(window)).toHaveCount(0);

  // A file outside the folder that is open, which the watcher of the workspace does not see.
  await command(window, 'View: Close All Editors');
  const outside = mkdtempSync(join(tmpdir(), 'cartouche-outside-'));
  try {
    const file = join(outside, 'outside.uml.yaml');
    writeFileSync(file, broken);
    await command(window, 'File: Open File...');
    await enterPath(window, file);
    await expect(textOf(window)).toBeVisible();
    await expect(problems(window)).not.toHaveCount(0);
    unlinkSync(file);
    await expect(problems(window)).toHaveCount(0);
    writeFileSync(file, broken);
    await expect(problems(window)).not.toHaveCount(0);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('clears the problems below a folder that is deleted or renamed', async () => {
  code = await startVsCode(FILE, { ...DIALOGS, 'cartouche.defaultView': 'text' });
  const { window } = code;
  await expect(textOf(window)).toBeVisible();
  const broken = `${read(FILE)}  - [\n`;
  await command(window, 'View: Close All Editors');
  await command(window, 'Problems: Focus on Problems View');

  // Inside the folder that is open, and outside, where the watcher of the workspace sees nothing.
  const outside = mkdtempSync(join(tmpdir(), 'cartouche-outside-'));
  try {
    for (const root of [code!.folder, outside]) {
      // The folder of the file and one further up.
      const parent = join(root, 'above', 'aaa');
      const file = join(parent, 'bad.uml.yaml');
      for (const folder of [parent, dirname(parent)]) {
        const away = `${folder}-away`;
        for (const gone of [
          () => rmSync(folder, { recursive: true }),
          () => renameSync(folder, away),
        ]) {
          mkdirSync(parent, { recursive: true });
          writeFileSync(file, broken);
          await command(window, 'File: Open File...');
          await enterPath(window, file);
          // As text or, when VS Code remembers it so, as a diagram: the problems are the same.
          await expect(problems(window)).not.toHaveCount(0);
          gone();
          await expect(problems(window)).toHaveCount(0);
          await command(window, 'View: Close All Editors');
          rmSync(away, { recursive: true, force: true });
        }
      }
    }
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

test('switches between text and diagram, and shows one beside the other', async () => {
  code = await startVsCode(FILE);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();

  await action(window, 'Show as Text').click();
  await expect(textOf(window)).toBeVisible();
  await expect(tabs(window)).toHaveCount(1);
  await action(window, 'Show as Diagram').click();
  await expect(nameIn(window)).toBeVisible();
  await expect(tabs(window)).toHaveCount(1);

  await command(window, 'Cartouche: Open Text to the Side');
  await expect(window.locator('.editor-group-container')).toHaveCount(2);
  await expect(textOf(window)).toBeVisible();
  await expect(nameIn(window)).toBeVisible();

  await command(window, 'View: Close All Editors');
  await open(window, FILE);
  await expect(nameIn(window)).toBeVisible();
  await command(window, 'Cartouche: Show as Text');
  await expect(textOf(window)).toBeVisible();
  await command(window, 'Cartouche: Open Diagram to the Side');
  await expect(window.locator('.editor-group-container')).toHaveCount(2);
  await expect(textOf(window)).toBeVisible();
  await expect(nameIn(window)).toBeVisible();
});

test('opens the diagram on request when the text opens first', async () => {
  code = await startVsCode(FILE, { 'cartouche.defaultView': 'text' });
  const { window } = code;
  await expect(textOf(window)).toBeVisible();

  await command(window, 'Cartouche: Show as Diagram');
  await expect(nameIn(window)).toBeVisible();
  await command(window, 'Cartouche: Show as Text');
  await expect(textOf(window)).toBeVisible();
  // The command of VS Code does the same as that of the extension.
  await command(window, 'View: Reopen Editor With...');
  await pick(window, 'Cartouche Diagram');
  await expect(nameIn(window)).toBeVisible();
  await expect(tabs(window)).toHaveCount(1);
});

test('acts on the file that is clicked in the Explorer, not on the active editor', async () => {
  // The context menu of VS Code itself, not that of the system, which a test cannot reach.
  code = await startVsCode(FILE, { ...DIALOGS, 'window.menuStyle': 'custom' });
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();
  const menu = window.locator('.context-view .monaco-menu');
  const entry = (name: string) => menu.getByRole('menuitem', { name });
  const rightClick = async (file: string) => {
    const item = window
      .locator('.explorer-viewlet')
      .getByRole('treeitem', { name: file, exact: true });
    await scrollTo(window, item);
    await item.click({ button: 'right' });
  };
  const choose = async (file: string, name: string) => {
    await rightClick(file);
    // VS Code ignores the mouse on an entry for a moment after the menu opened; the menu then stays.
    await expect(async () => {
      await entry(name).click({ timeout: 1000 });
      await expect(menu).toBeHidden({ timeout: 1000 });
    }).toPass();
  };

  // Another file than the one of the active editor.
  await choose('shop.er.yaml', 'Export Diagram');
  await pick(window, 'SVG');
  const target = join(code!.folder, 'picture.svg');
  await enterPath(window, target);
  await expect.poll(() => existsSync(target)).toBe(true);
  expect(read('picture.svg')).toContain('Customer');

  await choose('library.er.yaml', 'Show as Text');
  await expect(textOf(window)).toContainText('name: Library');
  await choose('blog.er.yaml', 'Show as Diagram');
  await expect(nameIn(window)).toHaveValue('Blog');

  // Not on other files.
  writeFileSync(join(code!.folder, 'notes.yaml'), 'a: 1\n');
  await rightClick('notes.yaml');
  await expect(entry('Copy Path').first()).toBeVisible();
  for (const name of ['Show as Diagram', 'Show as Text', 'Export Diagram']) {
    await expect(entry(name)).toHaveCount(0);
  }
  await window.keyboard.press('Escape');
});

test('creates a diagram of a kind and asks before it replaces one', async () => {
  code = await startVsCode(FILE, DIALOGS);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'sequence diagram');
  await enterPath(window, join(code!.folder, 'checkout.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('checkout');
  await expect(diagram(window).locator('cx-sequence-canvas')).toBeVisible();
  expect(read('checkout.uml.yaml')).toContain('kind: sequence-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'entity-relationship diagram');
  await enterPath(window, join(code!.folder, 'orders.er.yaml'));
  await expect(nameIn(window)).toHaveValue('orders');
  await expect(diagram(window).locator('cx-er-canvas')).toBeVisible();
  expect(read('orders.er.yaml')).toContain('kind: er-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'state diagram');
  await enterPath(window, join(code!.folder, 'door.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('door');
  await expect(diagram(window).locator('cx-state-canvas')).toBeVisible();
  expect(read('door.uml.yaml')).toContain('kind: state-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'activity diagram');
  await enterPath(window, join(code!.folder, 'parcel.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('parcel');
  await expect(diagram(window).locator('cx-activity-canvas')).toBeVisible();
  expect(read('parcel.uml.yaml')).toContain('kind: activity-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'component diagram');
  await enterPath(window, join(code!.folder, 'system.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('system');
  await expect(diagram(window).locator('cx-component-canvas')).toBeVisible();
  expect(read('system.uml.yaml')).toContain('kind: component-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'use case diagram');
  await enterPath(window, join(code!.folder, 'actors.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('actors');
  await expect(diagram(window).locator('cx-use-case-canvas')).toBeVisible();
  expect(read('actors.uml.yaml')).toContain('kind: use-case-diagram');

  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'deployment diagram');
  await enterPath(window, join(code!.folder, 'servers.uml.yaml'));
  await expect(nameIn(window)).toHaveValue('servers');
  await expect(diagram(window).locator('cx-deployment-canvas')).toBeVisible();
  expect(read('servers.uml.yaml')).toContain('kind: deployment-diagram');

  // Without the ending the dialog knows of no file; the extension asks.
  const original = read(FILE);
  await command(window, 'Cartouche: New Diagram');
  await pick(window, 'class diagram');
  await enterPath(window, join(code!.folder, 'observer'));
  const question = window.locator('.monaco-dialog-box');
  await expect(question).toContainText('already exists');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toHaveCount(0);
  expect(read(FILE)).toBe(original);
});

test('makes a class diagram of the C# files of a folder, which is written only when saved', async () => {
  code = await startVsCode(FILE, { ...DIALOGS, 'window.menuStyle': 'custom' });
  const { window, folder } = code;
  await expect(nameIn(window)).toBeVisible();
  mkdirSync(join(folder, 'shop'));
  writeFileSync(
    join(folder, 'shop', 'Order.cs'),
    'namespace Shop;\npublic class Order {}\npublic delegate void Changed();\n',
  );
  const file = join(folder, 'shop', 'shop.uml.yaml');

  const item = window
    .locator('.explorer-viewlet')
    .getByRole('treeitem', { name: 'shop', exact: true });
  // Folders are listed first, so it is in view once the Explorer has seen it.
  await expect(item).toBeVisible();
  await item.click({ button: 'right' });
  const menu = window.locator('.context-view .monaco-menu');
  await expect(async () => {
    await menu.getByRole('menuitem', { name: 'Class Diagram from Code' }).click({ timeout: 1000 });
    await expect(menu).toBeHidden({ timeout: 1000 });
  }).toPass();

  await expect(nameIn(window)).toHaveValue('shop');
  await expect(diagram(window).locator('cx-class-canvas')).toContainText('Order');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(1);
  await expect(
    window.locator('.notification-toast', { hasText: 'Reading the code' }),
  ).toContainText('1 warning');
  await expect(window.locator('.part.panel')).toContainText('Order.cs:3:');
  expect(existsSync(file)).toBe(false);

  // Closed without saving, it stays closed and nothing is written. That of the sample remains.
  await expect(tabs(window)).toHaveCount(2);
  await command(window, 'View: Revert and Close Editor');
  await expect(tabs(window)).toHaveCount(1);
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(0);
  expect(existsSync(file)).toBe(false);

  await command(window, 'Cartouche: Class Diagram from Code');
  // The dialog for a folder is accepted with its button.
  await expect(quickInput(window)).toHaveValue(/[\\/]/);
  await quickInput(window).fill(`${join(folder, 'shop')}/`);
  await window.locator('.quick-input-widget').getByRole('button', { name: 'Read C# Code' }).click();
  await expect(nameIn(window)).toHaveValue('shop');
  // Not one that was closed and came back.
  await expect(tabs(window)).toHaveCount(2);
  await command(window, 'File: Save');
  await expect.poll(() => existsSync(file)).toBe(true);
  expect(readFileSync(file, 'utf8')).toContain('name: Order');
});

test('imports a Mermaid file from the Explorer, which writes nothing', async () => {
  const mermaid = 'erDiagram\n  Customer ||--o{ Invoice : pays\n';
  const settings = { ...DIALOGS, 'window.menuStyle': 'custom' };
  code = await startVsCode(FILE, settings, { 'billing.mmd': mermaid });
  const { window, folder } = code;
  await expect(nameIn(window)).toBeVisible();

  const item = window
    .locator('.explorer-viewlet')
    .getByRole('treeitem', { name: 'billing.mmd', exact: true });
  await scrollTo(window, item);
  await item.click({ button: 'right' });
  const menu = window.locator('.context-view .monaco-menu');
  await expect(async () => {
    await menu.getByRole('menuitem', { name: 'Import as Diagram' }).click({ timeout: 1000 });
    await expect(menu).toBeHidden({ timeout: 1000 });
  }).toPass();

  await expect(nameIn(window)).toHaveValue('billing');
  await expect(diagram(window).locator('cx-er-canvas')).toContainText('Invoice');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(1);
  expect(existsSync(join(folder, 'billing.er.yaml'))).toBe(false);
  expect(read('billing.mmd')).toBe(mermaid);
});

test('exports the open diagram as SVG and PNG', async () => {
  code = await startVsCode(FILE, DIALOGS);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();

  for (const format of ['SVG', 'PNG']) {
    const target = join(code!.folder, `picture.${format.toLowerCase()}`);
    await command(window, 'Cartouche: Export Diagram');
    await pick(window, format);
    await enterPath(window, target);
    await expect.poll(() => existsSync(target)).toBe(true);
  }
  expect(read('picture.svg')).toMatch(/^<svg/);
  const png = readFileSync(join(code!.folder, 'picture.png'));
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(readdirSync(code!.folder).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

test('has the schema it names', async () => {
  code = await startVsCode(FILE);
  const extension = fileURLToPath(new URL('..', import.meta.url));
  const { contributes } = JSON.parse(readFileSync(join(extension, 'package.json'), 'utf8'));
  const [uml, er, c4, mindmap, flow, dfd] = contributes.yamlValidation;
  expect([
    uml.fileMatch,
    er.fileMatch,
    c4.fileMatch,
    mindmap.fileMatch,
    flow.fileMatch,
    dfd.fileMatch,
  ]).toEqual([
    '*.uml.yaml',
    '*.er.yaml',
    '*.c4.yaml',
    '*.mindmap.yaml',
    '*.flow.yaml',
    '*.dfd.yaml',
  ]);
  const schema = join(extension, uml.url);
  const { oneOf } = JSON.parse(readFileSync(schema, 'utf8'));
  for (const { $ref } of oneOf) expect(existsSync(join(dirname(schema), $ref))).toBe(true);
  // An `$id` would send the `$ref`s to the site instead of to these files.
  for (const file of readdirSync(dirname(schema))) {
    expect(JSON.parse(readFileSync(join(dirname(schema), file), 'utf8'))).not.toHaveProperty('$id');
  }
  for (const { url } of [er, c4, mindmap, flow, dfd])
    expect(existsSync(join(extension, url))).toBe(true);
});
