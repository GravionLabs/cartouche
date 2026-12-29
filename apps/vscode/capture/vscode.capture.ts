// The pictures of docs/guide/vscode.md, one test for each, in a light and a dark theme: a real VS
// Code, started as the tests start it (../test/vscode.ts), at a fixed size.
// Follows apps/vscode/capture of GravionLabs/ariadne at 58d8016.

import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { command, diagram, startVsCode, type VsCode } from '../test/vscode';

const IMAGES = join(import.meta.dirname, '../../../docs/images/guide');
const SIZE = { width: 1440, height: 900 };
/** A picture over this is too big for a repository that keeps every version of it. */
const MAX_PNG_BYTES = 400_000;

const THEMES = { light: 'Default Light Modern', dark: 'Default Dark Modern' };

const SETTINGS = {
  'editor.fontFamily': "'DejaVu Sans Mono', monospace",
  'editor.fontSize': 14,
  'editor.minimap.enabled': false,
  'editor.stickyScroll.enabled': false,
  'window.commandCenter': false,
  'window.zoomLevel': 0,
  'workbench.editor.enablePreview': false,
  'git.enabled': false,
};

const SAMPLE = readFileSync(
  join(import.meta.dirname, '../../../docs/examples/order-domain.uml.yaml'),
  'utf8',
);

/** The sample with two mistakes: a relation to a class that is not there, and a name used twice. */
const BROKEN = SAMPLE.replace('    to: order-repository\n', '    to: order-store\n').replace(
  '    name: OrderLine\n',
  '    name: Order\n',
);

const PAGE = `# Orders

A fenced block:

\`\`\`uml
kind: class-diagram
version: 1
name: Order lines
classes:
  - id: order
    name: Order
  - id: line
    name: OrderLine
relations:
  - id: lines
    kind: composition
    from: order
    to: line
\`\`\`

A link to a file:

![sign in](sign-in.uml.yaml)
`;

let code: VsCode | undefined;

test.afterEach(async () => {
  const started = code;
  code = undefined;
  await started?.close();
});

/** A VS Code of the size of the pictures, showing one file, without notices. */
async function start(
  theme: keyof typeof THEMES,
  file: string,
  files: Record<string, string>,
  settings: Record<string, unknown> = {},
): Promise<Page> {
  code = await startVsCode(
    file,
    { ...SETTINGS, ...settings, 'workbench.colorTheme': THEMES[theme] },
    files,
  );
  const { application, window } = code;
  await application.evaluate(({ BrowserWindow }, size) => {
    BrowserWindow.getAllWindows()[0]!.setBounds({ x: 0, y: 0, ...size });
  }, SIZE);
  await expect.poll(() => window.evaluate(() => innerWidth)).toBe(SIZE.width);
  return window;
}

/** The window, written as `docs/images/guide/vscode-<name>-<theme>.png`. */
async function shot(window: Page, name: string, theme: string): Promise<void> {
  await command(window, 'Notifications: Clear All Notifications');
  // Nothing hovered; and time for what still moves: fonts, the layout of a diagram, a closing picker.
  await window.mouse.move(2, SIZE.height - 2);
  await window.waitForTimeout(1500);
  // A palette image: an interface has few colors, and the file is much smaller.
  const png = await sharp(await window.screenshot({ caret: 'hide' }))
    .png({ palette: true, quality: 90, compressionLevel: 9 })
    .toBuffer();
  expect(png.length, `bytes of vscode-${name}-${theme}.png`).toBeLessThanOrEqual(MAX_PNG_BYTES);
  mkdirSync(IMAGES, { recursive: true });
  writeFileSync(join(IMAGES, `vscode-${name}-${theme}.png`), png);
}

for (const theme of ['light', 'dark'] as const) {
  test(`beside-text ${theme}`, async () => {
    // A small sample: it stays readable in half a window.
    const window = await start(theme, 'observer.uml.yaml', {});
    const canvas = diagram(window).locator('cx-class-canvas');
    await expect(canvas.locator('.f-node').first()).toBeVisible();
    await command(window, 'Cartouche: Open Text to the Side');
    await expect(window.locator('.monaco-editor .view-lines')).toBeVisible();
    // Room for both: the Explorer has done its work.
    await command(window, 'View: Toggle Primary Side Bar Visibility');
    // The pane is narrower than when the diagram was drawn.
    await diagram(window).getByRole('button', { name: 'Fit to screen' }).click();
    await shot(window, 'beside-text', theme);
  });

  test(`problems ${theme}`, async () => {
    const file = 'order-domain.uml.yaml';
    const window = await start(
      theme,
      file,
      { [file]: BROKEN },
      { 'cartouche.defaultView': 'text' },
    );
    await expect(window.locator('.monaco-editor .view-lines')).toBeVisible();
    await command(window, 'Problems: Focus on Problems View');
    const problems = window.locator('.markers-panel .monaco-list-row');
    await expect(problems.filter({ hasText: 'order-store' }).first()).toBeVisible();
    await shot(window, 'problems', theme);
  });

  test(`markdown-preview ${theme}`, async () => {
    const window = await start(theme, 'orders.md', { 'orders.md': PAGE });
    await command(window, 'Markdown: Open Preview to the Side');
    const pictures = diagram(window).locator('.cartouche-diagram img:visible');
    await expect(pictures).toHaveCount(2);
    for (const picture of await pictures.all()) {
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    await shot(window, 'markdown-preview', theme);
  });
}
