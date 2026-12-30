import { expect, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diagram, MINIMUM_VSCODE_VERSION, startVsCode, type VsCode } from './vscode';

/** Not the version of package.json, so that the file has to carry the one that was asked for. */
const VERSION = '0.9.1';

const script = fileURLToPath(new URL('../scripts/package.mjs', import.meta.url));

let out: string;
let code: VsCode | undefined;

test.beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'cartouche-vsix-'));
  // The tests run against the built extension, so it is packed as it is.
  execFileSync(process.execPath, [script, VERSION, '--no-build', '--out', out], { stdio: 'pipe' });
});

test.afterEach(async () => {
  const started = code;
  code = undefined;
  await started?.close();
});

test.afterAll(() => {
  rmSync(out, { recursive: true, force: true });
});

test('packing fails and leaves no file when the .vsix is over its budget', () => {
  // In `dist`, which is packed and which the next build empties. Random bytes do not compress.
  const filler = fileURLToPath(new URL('../dist/size-budget-filler.bin', import.meta.url));
  const tooLarge = join(out, 'too-large');
  try {
    writeFileSync(filler, randomBytes(1_000_000));
    const run = spawnSync(process.execPath, [script, VERSION, '--no-build', '--out', tooLarge], {
      encoding: 'utf8',
    });
    expect(run.stderr).toMatch(/has \d+ bytes, more than its budget of \d+/);
    expect(run.status).toBe(1);
    expect(readdirSync(tooLarge)).toEqual([]);
  } finally {
    rmSync(filler, { force: true });
  }
});

// The oldest VS Code the extension names, and the pinned one, in which the other tests run too.
for (const [name, version] of [
  [`VS Code ${MINIMUM_VSCODE_VERSION}, the oldest it names`, MINIMUM_VSCODE_VERSION],
  ['the pinned VS Code', undefined],
] as const) {
  test(`the packed file installs into ${name}, which opens a sample with it`, async () => {
    await installsAndOpens(version);
  });
}

// Only an installed extension: VS Code never switches off one under development, so the tests that run
// it from this folder would pass without `capabilities.untrustedWorkspaces`.
test('the packed file opens and edits a diagram in a workspace that is not trusted', async () => {
  const file = 'observer.uml.yaml';
  const trust = {
    'security.workspace.trust.enabled': true,
    // No question about the folder, which then stays not trusted.
    'security.workspace.trust.startupPrompt': 'never',
  };
  code = await startVsCode(file, trust, {}, join(out, `cartouche-vscode-${VERSION}.vsix`));
  const { window, folder } = code;
  await expect(window.locator('.part.statusbar')).toContainText('Restricted Mode');

  const name = diagram(window).getByRole('textbox', { name: 'Diagram name' });
  await expect(diagram(window).locator('cx-class-canvas')).toBeVisible();
  await name.fill('Not trusted');
  await name.press('Enter');
  await expect(window.locator('.tabs-container .tab.dirty')).toHaveCount(1);
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
  await expect
    .poll(() => readFileSync(join(folder, file), 'utf8'))
    .toContain('name: Not trusted\n');
  await expect(window.locator('.part.statusbar')).toContainText('Restricted Mode');
  expect(code.violations).toEqual([]);
});

async function installsAndOpens(version: string | undefined): Promise<void> {
  const vsix = join(out, `cartouche-vscode-${VERSION}.vsix`);
  code = await startVsCode('observer.uml.yaml', {}, {}, vsix, version);
  if (version) expect(code.version).toBe(version);

  const canvas = diagram(code.window).locator('cx-class-canvas');
  await expect(canvas).toBeVisible();
  await expect(diagram(code.window).locator('.error, .messages, .unreadable')).toHaveCount(0);
  expect(code.violations).toEqual([]);

  const name = `gravionlabs.cartouche-vscode-${VERSION}`;
  expect(readdirSync(code.extensions)).toContain(name);
  const installed = join(code.extensions, name);
  const files = readdirSync(installed, { recursive: true, encoding: 'utf8' }).map((file) =>
    file.replaceAll('\\', '/'),
  );
  expect(files).toEqual(
    expect.arrayContaining([
      'icon.png',
      'readme.md',
      'changelog.md',
      'LICENSE.txt',
      'dist/extension.js',
      'dist/extension.browser.js',
      'dist/resvg.wasm',
      'dist/web-tree-sitter.wasm',
      'dist/tree-sitter-c_sharp.wasm',
      'dist/webview/index.html',
    ]),
  );
  // Neither sources, tests nor what builds them.
  expect(files.filter((file) => /^(src|test|scripts|node_modules)(\/|$)/.test(file))).toEqual([]);
  expect(files.filter((file) => /\.(ts|map|mjs)$/.test(file))).toEqual([]);

  const license = readFileSync(join(installed, 'LICENSE.txt'), 'utf8');
  expect(license).toContain('MIT License');
  expect(license).toContain('Apache License');
  // Its entries come from the git history, which a shallow clone (CI) does not have.
  expect(readFileSync(join(installed, 'changelog.md'), 'utf8')).toContain('# Changelog');
  expect(existsSync(join(installed, '.vsixmanifest'))).toBe(true);
  const manifest = readFileSync(join(installed, '.vsixmanifest'), 'utf8');
  expect(manifest).toContain('Id="Microsoft.VisualStudio.Code.PreRelease" Value="true"');
  // What VS Code for the Web and the Marketplace take it for.
  expect(manifest).toContain(
    'Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace,web"',
  );
}
