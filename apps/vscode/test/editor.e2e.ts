import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { command, diagram, pick, quickOpen, scrollTo, startVsCode, type VsCode } from './vscode';

/** Set by `scripts/verify.sh --whole`: the whole flow for every kind, as before a release. */
const WHOLE = process.env['CARTOUCHE_WHOLE_SET'] === '1';

/** One sample of each kind, with what its canvas is and a text the sample writes. */
const KINDS = [
  { kind: 'class', file: 'observer.uml.yaml', canvas: 'cx-class-canvas' },
  { kind: 'sequence', file: 'sign-in.uml.yaml', canvas: 'cx-sequence-canvas' },
  { kind: 'entity-relationship', file: 'shop.er.yaml', canvas: 'cx-er-canvas' },
  { kind: 'state', file: 'order.uml.yaml', canvas: 'cx-state-canvas' },
  { kind: 'activity', file: 'activity.uml.yaml', canvas: 'cx-activity-canvas' },
  { kind: 'component', file: 'component.uml.yaml', canvas: 'cx-component-canvas' },
  { kind: 'use case', file: 'use-case.uml.yaml', canvas: 'cx-use-case-canvas' },
  { kind: 'deployment', file: 'deployment.uml.yaml', canvas: 'cx-deployment-canvas' },
  { kind: 'C4', file: 'container.c4.yaml', canvas: 'cx-c4-canvas' },
  { kind: 'mind map', file: 'launch.mindmap.yaml', canvas: 'cx-mindmap-canvas' },
  { kind: 'flow chart', file: 'shapes.flow.yaml', canvas: 'cx-flowchart-canvas' },
  { kind: 'data flow', file: 'shop.dfd.yaml', canvas: 'cx-dfd-canvas' },
];

/** Beside `samples/`: the diagrams of the tests of the other kinds. */
const FILES = {
  'activity.uml.yaml': readFileSync(
    new URL('../../../testdata/activity-diagram/order.uml.yaml', import.meta.url),
    'utf8',
  ),
  'component.uml.yaml': readFileSync(
    new URL('../../../testdata/component-diagram/shop.uml.yaml', import.meta.url),
    'utf8',
  ),
  'use-case.uml.yaml': readFileSync(
    new URL('../../../testdata/use-case-diagram/shop.uml.yaml', import.meta.url),
    'utf8',
  ),
  'deployment.uml.yaml': readFileSync(
    new URL('../../../testdata/deployment-diagram/shop.uml.yaml', import.meta.url),
    'utf8',
  ),
  'order.uml.yaml': readFileSync(
    new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url),
    'utf8',
  ),
  'container.c4.yaml': readFileSync(
    new URL('../../../testdata/c4-diagram/container.c4.yaml', import.meta.url),
    'utf8',
  ),
  'launch.mindmap.yaml': readFileSync(
    new URL('../../../testdata/mindmap/launch.mindmap.yaml', import.meta.url),
    'utf8',
  ),
  'shapes.flow.yaml': readFileSync(
    new URL('../../../testdata/flowchart/shapes.flow.yaml', import.meta.url),
    'utf8',
  ),
  'shop.dfd.yaml': readFileSync(
    new URL('../../../testdata/data-flow-diagram/shop.dfd.yaml', import.meta.url),
    'utf8',
  ),
  'shop.er.yaml': readFileSync(
    new URL('../../../packages/er/src/testing/shop.er.yaml', import.meta.url),
    'utf8',
  ),
};

let code: VsCode | undefined;

test.afterEach(async () => {
  // Forgotten first: a test whose start fails must not close the VS Code of the one before.
  const started = code;
  code = undefined;
  await started?.close();
  // Every diagram of every test runs under the content security policy.
  expect(started?.violations ?? []).toEqual([]);
});

/** The key of VS Code for saving and undoing. */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

const nameIn = (window: Page) => diagram(window).getByRole('textbox', { name: 'Diagram name' });
const dirtyTabs = (window: Page) => window.locator('.tabs-container .tab.dirty');

async function rename(window: Page, name: string): Promise<void> {
  await nameIn(window).fill(name);
  await nameIn(window).press('Enter');
}

const closeByMouse = (window: Page) =>
  window.locator('.tabs-container .tab.active .tab-actions .action-label').click();

const read = (file: string) => readFileSync(join(code!.folder, file), 'utf8');

test('opens a file of every kind: its canvas shows, and no error', async () => {
  // Twelve diagrams in one test.
  test.slow();
  code = await startVsCode(KINDS[0]!.file, {}, FILES);
  const { window } = code;

  for (const { kind, file, canvas } of KINDS) {
    await test.step(kind, async () => {
      // One diagram at a time, so that what is checked is that of this file.
      await command(window, 'View: Close All Editors');
      await expect(window.locator('.tabs-container .tab')).toHaveCount(0);
      await expect(window.locator('iframe.webview.ready:visible')).toHaveCount(0);
      await quickOpen(window, file);
      await expect(diagram(window).locator(canvas)).toBeVisible();
      await expect(nameIn(window)).toHaveValue(/^name: (.*)$/m.exec(read(file))![1]!);
      await expect(diagram(window).locator('.error, .messages, .unreadable')).toHaveCount(0);
      // Here, to name the kind; after the test it would not be known.
      expect(code!.violations).toEqual([]);
    });
  }
});

/**
 * The flow of one kind stands for all: what goes between the editor and VS Code is the same for every
 * kind. The whole set runs it for each.
 */
for (const { kind, file, canvas } of WHOLE ? KINDS : KINDS.slice(0, 1)) {
  test(`${kind}: opens a diagram, changes, saves, undoes and follows the text`, async () => {
    code = await startVsCode(file, {}, FILES);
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
    writeFileSync(join(code!.folder, file), original.replace(title, 'From disk'));
    await expect(nameIn(window)).toHaveValue('From disk');

    // And the text editor beside the diagram.
    await command(window, 'View: Split Editor Right');
    // The next command is for the second diagram, so that one has to be there.
    const second = window.locator('iframe.webview.ready:visible').nth(1);
    await expect(
      second.contentFrame().frameLocator('iframe#active-frame').locator(canvas),
    ).toBeVisible();
    await command(window, 'View: Reopen Editor With Text Editor');
    // By keyboard, as VS Code gives a text editor the focus when it opens: a click right after that can
    // take the focus away, and the typed text goes nowhere.
    await expect(window.locator('.monaco-editor.focused')).toBeVisible();
    const cursor = window.locator('.statusbar-item', { hasText: /^Ln \d+, Col \d+$/ });
    await expect(cursor).toHaveText('Ln 1, Col 1');
    const lines = read(file).split('\n');
    const line = lines.indexOf('name: From disk');
    for (let i = 0; i < line; i++) await window.keyboard.press('ArrowDown');
    await window.keyboard.press('End');
    await expect(cursor).toHaveText(`Ln ${line + 1}, Col ${lines[line]!.length + 1}`);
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

  await closeByMouse(window);
  await window
    .locator('.monaco-dialog-box')
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect.poll(() => read(file)).toContain('name: Moved\n');
  await expect(window.locator('.tabs-container .tab')).toHaveCount(0);

  await command(window, 'View: Reopen Closed Editor');
  await expect(nameIn(window)).toHaveValue('Moved');
});

/** Only a real webview shows whether its clipboard takes a picture. */
test('copies the picture of a diagram to the clipboard as a PNG', async () => {
  test.skip(process.platform !== 'linux', 'The other systems are tried by hand.');
  code = await startVsCode(KINDS[0]!.file);
  const { window, application } = code;
  await expect(nameIn(window)).toBeVisible();
  await application.evaluate(({ clipboard }) => clipboard.clear());

  // The bottom left corner is free of cards and panels, so this is the menu of the canvas.
  const flow = diagram(window).locator(`${KINDS[0]!.canvas} f-flow`);
  const { height } = (await flow.boundingBox())!;
  await flow.click({ button: 'right', position: { x: 20, y: height - 20 } });
  await diagram(window).getByRole('menuitem', { name: 'Copy picture' }).click();

  // What is on the clipboard of the system, as Electron reads it for another program.
  await expect
    .poll(() =>
      application.evaluate(({ clipboard }) => ({
        formats: clipboard.availableFormats(),
        empty: clipboard.readImage().isEmpty(),
      })),
    )
    .toEqual({ formats: expect.arrayContaining(['image/png']), empty: false });
  await expect(diagram(window).locator('.messages')).toHaveCount(0);
});

test('renames a participant in place on the canvas of a sequence diagram', async () => {
  const file = KINDS[1]!.file;
  code = await startVsCode(file);
  const { window } = code;
  // By its text: the canvas moves what is selected behind the other heads.
  const head = (name: string) =>
    diagram(window).locator('cx-sequence-canvas .head', { hasText: name });
  await head('AuthService').click();
  await window.keyboard.press('F2');
  const field = diagram(window).locator('textarea.rename');
  await expect(field).toBeFocused();

  await window.keyboard.type('Typed name');
  await expect(field).toHaveValue('Typed name');
  await window.keyboard.press('Enter');

  await expect(field).toHaveCount(0);
  await expect(head('Typed name')).toBeVisible();
  await window.keyboard.press(`${MOD}+s`);
  await expect.poll(() => read(file)).toContain('name: Typed name');
});

test('adds topics to a mind map with Tab and Enter', async () => {
  const file = 'launch.mindmap.yaml';
  code = await startVsCode(file, {}, FILES);
  const { window } = code;
  const canvas = diagram(window).locator('cx-mindmap-canvas');
  const field = canvas.getByRole('textbox', { name: 'Name' });

  await canvas.locator('.f-node .text', { hasText: /^Support$/ }).click();
  // Tab adds a child and opens the field of its name; VS Code must not take either key.
  await window.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await window.keyboard.type('Hotline');
  await window.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  // Enter adds a sibling of the topic that is selected.
  await window.keyboard.press('Enter');
  await expect(field).toBeFocused();
  await window.keyboard.type('Forum');
  await window.keyboard.press('Enter');
  await expect(field).toHaveCount(0);

  await window.keyboard.press(`${MOD}+s`);
  await expect.poll(() => read(file)).toContain('text: Forum');
  expect(read(file)).toContain('text: Hotline');
});

/** Ways to make a change right before the tab is closed, from a tab without unsaved changes. */
const LATE = [
  { how: 'entered with Enter', change: (window: Page) => rename(window, 'Late') },
  { how: 'typed without Enter', change: (window: Page) => nameIn(window).fill('Late') },
];

for (const { how, change } of LATE) {
  test(`keeps a name ${how} when the tab is closed by mouse at once`, async () => {
    const file = KINDS[0]!.file;
    code = await startVsCode(file);
    const { window } = code;
    await expect(nameIn(window)).toBeVisible();
    await expect(dirtyTabs(window)).toHaveCount(0);

    await change(window);
    await closeByMouse(window);

    // VS Code asks if it knew of the change in time; otherwise the diagram comes back, unsaved.
    const ask = window.locator('.monaco-dialog-box');
    await expect(ask.or(dirtyTabs(window).and(window.locator('.active')))).toBeVisible();
    if (await ask.isVisible()) {
      await ask.getByRole('button', { name: 'Save', exact: true }).click();
    } else {
      await expect(nameIn(window)).toHaveValue('Late');
      await window.keyboard.press(`${MOD}+s`);
    }
    await expect.poll(() => read(file)).toContain('name: Late\n');
  });
}

test('keeps a text of the source panel that is not valid when the tab is closed', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();
  const original = read(file);
  await diagram(window).locator('.source-toggle').click();
  const source = diagram(window).locator('.cm-content');
  await source.click();
  await window.keyboard.press(`${MOD}+End`);
  await window.keyboard.type('\n- [');
  await window.keyboard.press(`${MOD}+Home`);
  await source.locator('.cm-line', { hasText: /^name: / }).click();
  await window.keyboard.press('End');
  await window.keyboard.type('Probe');
  // Longer than the pause after which the text is read.
  await window.waitForTimeout(1000);
  await expect(dirtyTabs(window)).toHaveCount(0);

  await closeByMouse(window);

  // The diagram comes back, unsaved, and says what is wrong with the text.
  await expect(dirtyTabs(window)).toHaveCount(1);
  await expect(diagram(window).locator('.unreadable')).toContainText('Line');
  expect(read(file)).toBe(original);
  await window.keyboard.press(`${MOD}+s`);
  await expect.poll(() => read(file)).toMatch(/^name: .*Probe$/m);
  expect(read(file)).toContain('- [');
});

test('drops a change that is not to be saved', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();
  const original = read(file);

  await rename(window, 'Unwanted');
  await expect(dirtyTabs(window)).toHaveCount(1);
  await nameIn(window).fill('Unwanted too');
  await closeByMouse(window);
  await window.locator('.monaco-dialog-box').getByRole('button', { name: "Don't Save" }).click();

  await expect(window.locator('.tabs-container .tab')).toHaveCount(0);
  // Time in which a change applied after closing would bring the tab back.
  await window.waitForTimeout(1000);
  await expect(window.locator('.tabs-container .tab')).toHaveCount(0);
  expect(read(file)).toBe(original);
});

test('shows what cannot be read, and the diagram again once it can', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  await expect(nameIn(window)).toBeVisible();
  const original = read(file);

  writeFileSync(join(code!.folder, file), `${original}  - [\n`);
  await expect(diagram(window).locator('.unreadable')).toContainText('Line');
  writeFileSync(join(code!.folder, file), original);
  await expect(diagram(window).locator('cx-class-canvas')).toBeVisible();
  await expect(dirtyTabs(window)).toHaveCount(0);

  // The source panel is the other editor that adds styles at run time.
  await diagram(window).locator('.source-toggle').click();
  await expect(diagram(window).locator('.cm-gutters')).toBeVisible();
  await expect(diagram(window).locator('.cm-gutters')).toHaveCSS('border-right-style', 'solid');
});

/** The themes of VS Code, with the classes of the theme of Cartouche that goes with each. */
const THEMES = [
  { label: 'Dark High Contrast', kind: 'vscode-high-contrast', own: 'app-dark app-high-contrast' },
  { label: 'Light Modern', kind: 'vscode-light', own: '' },
  { label: 'Dark Modern', kind: 'vscode-dark', own: 'app-dark' },
  { label: 'Light High Contrast', kind: 'vscode-high-contrast-light', own: '' },
];

/** Which of the colors and the font the editor takes from VS Code are not those of VS Code. */
const notOfVsCode = (window: Page) =>
  diagram(window)
    .locator('cx-class-canvas .f-flow')
    .evaluate((canvas) => {
      const style = getComputedStyle(canvas);
      const token = (name: string) => style.getPropertyValue(name).trim();
      return [
        ['--h-surface-panel', '--vscode-editor-background'],
        ['--h-text-color', '--vscode-editor-foreground'],
        ['--h-font-family-sans', '--vscode-font-family'],
        ['--h-focus-ring-color', '--vscode-focusBorder'],
      ].filter(([ours, theirs]) => !token(theirs!) || token(ours!) !== token(theirs!));
    });

/** A color of VS Code, as the browser computes it. */
const colorOfVsCode = (window: Page, variable: string) =>
  diagram(window)
    .locator('body')
    .evaluate((body, name) => {
      const probe = body.appendChild(body.ownerDocument.createElement('i'));
      probe.style.color = `var(${name})`;
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    }, variable);

/** Gives an element the focus as the keyboard does, so that it shows its ring. */
const focusByKeyboard = (element: Locator) =>
  element.evaluate((e: HTMLElement) => e.focus({ focusVisible: true } as FocusOptions));

const shadowOf = (element: Locator) => element.evaluate((e) => getComputedStyle(e).boxShadow);

/** Goes to an element of a canvas with the keyboard; the DOM focus stays on the flow. */
async function selectByKeyboard(window: Page, canvas: string): Promise<void> {
  await focusByKeyboard(diagram(window).locator(`${canvas} .f-flow`));
  await window.keyboard.press('ArrowDown');
}

/** What is drawn on a class card, a field and a button: the focus and the text of the field. */
async function drawsInColorsOfVsCode(window: Page): Promise<void> {
  const page = diagram(window);
  const ring = await colorOfVsCode(window, '--vscode-focusBorder');
  const text = await colorOfVsCode(window, '--vscode-editor-foreground');

  await expect(nameIn(window)).toHaveCSS('color', text);
  await focusByKeyboard(nameIn(window));
  await expect(nameIn(window)).toHaveCSS('border-top-color', ring);

  const card = page.locator('cx-class-canvas .f-node.f-selected .class-card');
  await selectByKeyboard(window, 'cx-class-canvas');
  await expect.poll(() => shadowOf(card)).toContain(`${ring} 0px 0px 0px 1px`);

  // Only an empty diagram has a button of Helix on its canvas.
  const file = KINDS[0]!.file;
  const original = read(file);
  writeFileSync(join(code!.folder, file), 'kind: class-diagram\nversion: 1\nname: Empty\n');
  const button = page
    .getByRole('button', { name: 'Add class', exact: true })
    .and(page.locator('.empty-diagram button'));
  await focusByKeyboard(button);
  await expect(button).toHaveCSS('outline-style', 'solid');
  await expect(button).toHaveCSS('outline-color', ring);
  writeFileSync(join(code!.folder, file), original);
  await expect(page.locator('cx-class-canvas .class-card').first()).toBeVisible();
}

test('follows the theme of VS Code, when it changes and at the start', async () => {
  const file = KINDS[0]!.file;
  code = await startVsCode(file);
  const { window } = code;
  const page = diagram(window);
  await expect(nameIn(window)).toBeVisible();

  const follows = async (kind: string, own: string) => {
    await expect(page.locator('body')).toHaveClass(new RegExp(`\\b${kind}\\b`));
    await expect(page.locator('html')).toHaveJSProperty('className', own);
    await expect.poll(() => notOfVsCode(window)).toEqual([]);
  };

  // By the picker: in the VS Code of the test, a high contrast theme in the settings it starts with
  // gives another theme.
  for (const { label, kind, own } of THEMES) {
    await command(window, 'Preferences: Color Theme');
    await pick(window, label);
    await follows(kind, own);

    // A diagram opened under this theme has it from the start.
    await command(window, 'View: Close Editor');
    await expect(window.locator('.tabs-container .tab')).toHaveCount(0);
    await command(window, 'View: Reopen Closed Editor');
    await expect(nameIn(window)).toBeVisible();
    await follows(kind, own);
    await drawsInColorsOfVsCode(window);
  }

  // Under the last theme: the other canvas elements take their ring from another token.
  const other = window
    .locator('.explorer-viewlet')
    .getByRole('treeitem', { name: KINDS[1]!.file, exact: true });
  await scrollTo(window, other);
  await other.dblclick();
  await expect(page.locator(KINDS[1]!.canvas)).toBeVisible();
  const ring = await colorOfVsCode(window, '--vscode-focusBorder');
  await selectByKeyboard(window, KINDS[1]!.canvas);
  const selected = page.locator(
    'cx-sequence-canvas .f-node.f-selected :is(.head, .message, .note)',
  );
  await expect.poll(() => shadowOf(selected)).toContain(ring);
  // VS Code is where a theme is chosen.
  await expect(page.getByRole('button', { name: /^Theme:/ })).toHaveCount(0);
  // Without a top bar, the walkthrough and the source panel are in the editor.
  await expect(page.getByRole('button', { name: 'Walkthrough' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Source', exact: true })).toBeVisible();
});
