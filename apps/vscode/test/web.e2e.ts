// The extension in VS Code for the Web: its bundle for the browser, in a web worker without Node,
// on a virtual file system.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { command, diagram, openAsDiagram, scrollTo } from './vscode';
import { startVsCodeWeb, type VsCodeWeb } from './vscode-web';

const OBSERVER = readFileSync(
  new URL('../../../samples/observer.uml.yaml', import.meta.url),
  'utf8',
);

const PAGE = `# Models

\`\`\`uml
kind: class-diagram
version: 1
name: Fenced
classes:
  - id: a
    name: Order
\`\`\`

![observer](observer.uml.yaml)
`;

/** The relation names a class that is not there; the classes are last, so one is added at the end. */
const BROKEN = `kind: class-diagram
version: 1
name: Broken
relations:
  - { id: lost, kind: association, from: a, to: nobody }
classes:
  - { id: a, name: Order }
`;

let code: VsCodeWeb | undefined;

test.afterEach(async () => {
  const started = code;
  code = undefined;
  await started?.close();
});

test('opens, saves, makes and exports diagrams in a virtual workspace', async () => {
  code = await startVsCodeWeb({ 'observer.uml.yaml': OBSERVER });
  const { window } = code;
  await openAsDiagram(window, await entryOf(window, 'observer.uml.yaml'));
  await expect(diagram(window).locator('cx-class-canvas')).toBeVisible();

  const name = diagram(window).getByRole('textbox', { name: 'Diagram name' });
  await name.fill('Saved on the web');
  await name.press('Enter');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(1);
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(0);
  await command(window, 'Cartouche: Show as Text');
  // Read anew from the file system.
  await command(window, 'File: Revert File');
  await expect(text(window)).toContainText('name: Saved on the web');

  await command(window, 'View: Close All Editors');
  await command(window, 'Cartouche: New Diagram…');
  await choose(window, 'class diagram');
  const input = window.locator('.quick-input-widget input');
  await expect(input).toHaveValue(/diagram\.uml\.yaml$/);
  await input.fill((await input.inputValue()).replace(/diagram\.uml\.yaml$/, 'made.uml.yaml'));
  await input.press('Enter');
  await expect(diagram(window).getByRole('textbox', { name: 'Diagram name' })).toHaveValue('made');

  for (const format of ['SVG', 'PNG']) {
    await command(window, 'Cartouche: Export Diagram');
    await choose(window, format);
    await expect(input).toHaveValue(new RegExp(`made\\.${format.toLowerCase()}$`));
    await input.press('Enter');
    await expect(window.locator('.quick-input-widget')).toBeHidden();
  }
  await openFile(window, 'made.svg');
  // VS Code shows it as a picture first.
  await window.getByRole('button', { name: 'Reopen as Source Text' }).click();
  await expect(text(window)).toContainText('<svg');
  // The status bar has the size of a picture that VS Code can read.
  await openFile(window, 'made.png');
  await expect(window.locator('.part.statusbar')).toContainText(/\d+x\d+/);

  expect(code.violations).toEqual([]);
});

test('makes a class diagram from C# code', async () => {
  code = await startVsCodeWeb({ 'Order.cs': 'public class Order { }\n' });
  const { window } = code;
  await (await entryOf(window, 'Order.cs')).click({ button: 'right' });
  // A menu of VS Code does not take a click that comes right after it opened, but it takes the key.
  await window.getByRole('menuitem', { name: 'Class Diagram from Code…' }).first().hover();
  await window.keyboard.press('Enter');

  // The parser is WebAssembly, which the web worker reads from the extension.
  await expect(diagram(window).locator('cx-class-canvas')).toContainText('Order');
  expect(code.violations).toEqual([]);
});

test('imports a Mermaid file in a virtual workspace', async () => {
  code = await startVsCodeWeb({ 'billing.mmd': 'erDiagram\n  Invoice\n' });
  const { window } = code;
  await (await entryOf(window, 'billing.mmd')).click({ button: 'right' });
  await window.getByRole('menuitem', { name: 'Import as Diagram' }).first().hover();
  await window.keyboard.press('Enter');

  await expect(diagram(window).locator('cx-er-canvas')).toContainText('Invoice');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(1);
  expect(code.violations).toEqual([]);
});

test('draws a fenced diagram in the Markdown preview and says that a linked file is not read', async () => {
  code = await startVsCodeWeb({ 'models.md': PAGE, 'observer.uml.yaml': OBSERVER });
  const { window } = code;
  await openFile(window, 'models.md');
  await command(window, 'Markdown: Open Preview');
  const preview = diagram(window);

  const shown = preview.locator('.cartouche-diagram img:visible');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('alt', /^Fenced\. /);
  await expect
    .poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(preview.locator('.cartouche-diagram-error')).toHaveText(
    'Diagram: observer.uml.yaml cannot be read from the workspace.',
  );
  expect(code.violations).toEqual([]);
});

test('lists the findings of a diagram file in the Problems panel', async () => {
  code = await startVsCodeWeb({ 'broken.uml.yaml': BROKEN });
  const { window } = code;
  await openAsDiagram(window, await entryOf(window, 'broken.uml.yaml'));
  await command(window, 'Cartouche: Show as Text');
  await command(window, 'Problems: Focus on Problems View');
  const problems = window.locator('.markers-panel .monaco-list-row');
  await expect(problems.filter({ hasText: 'unknown class "nobody"' })).toHaveCount(1);

  await text(window).locator('.view-line').first().click();
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await window.keyboard.insertText('  - { id: nobody, name: Nobody }');
  await expect(problems).toHaveCount(0);
  expect(code.violations).toEqual([]);
});

/** A file in the explorer: a virtual workspace has no search for files. */
async function entryOf(window: Page, file: string): Promise<Locator> {
  const entry = window
    .locator('.explorer-viewlet')
    .getByRole('treeitem', { name: file, exact: true });
  await scrollTo(window, entry);
  return entry;
}

async function openFile(window: Page, file: string): Promise<void> {
  await (await entryOf(window, file)).dblclick();
}

/** The text editor that is shown. */
const text = (window: Page) => window.locator('.editor-instance .monaco-editor .view-lines');

/** Picks an entry in the picker of a command, which may open the next one. */
async function choose(window: Page, label: string): Promise<void> {
  await window.locator('.quick-input-widget input').fill(label);
  await window.locator('.quick-input-list .monaco-list-row', { hasText: label }).first().click();
}
