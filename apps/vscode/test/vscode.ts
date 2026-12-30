import {
  _electron,
  expect,
  type ElectronApplication,
  type FrameLocator,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
} from '@vscode/test-electron';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Pinned, so that a new VS Code does not break the gate on a day nobody changed anything. Renovate
 * raises it in a pull request, where these tests run in the new version (`.github/renovate.json5`).
 */
const VSCODE_VERSION = '1.150.0';
// Apart from the line above, which scripts/cache-keys.sh and Renovate read.
export { VSCODE_VERSION };

const extension = fileURLToPath(new URL('..', import.meta.url));

/** The oldest VS Code that `engines.vscode` in package.json names, as `^1.2.3`. */
export const MINIMUM_VSCODE_VERSION = (
  JSON.parse(readFileSync(join(extension, 'package.json'), 'utf8')) as {
    engines: { vscode: string };
  }
).engines.vscode.replace(/^\^/, '');

/** The files the extension opens as a diagram, unless `cartouche.defaultView` says `text`. */
const DIAGRAM = /\.(uml|er|c4|mindmap|flow|dfd)\.yaml$/;

const samples = fileURLToPath(new URL('../../../samples', import.meta.url));

const SETTINGS = {
  'chat.disableAIFeatures': true,
  'extensions.autoUpdate': false,
  'files.autoSave': 'off',
  'files.hotExit': 'off',
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'window.dialogStyle': 'custom',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'workbench.startupEditor': 'none',
  'workbench.tips.enabled': false,
};

export interface VsCode {
  readonly window: Page;
  /** Of this VS Code, as it says itself. */
  readonly version: string;
  /** Of Electron, for what only it can do, as sizing the window. */
  readonly application: ElectronApplication;
  /** The folder that is open, with copies of the samples. */
  readonly folder: string;
  /** Where the installed extensions are. */
  readonly extensions: string;
  /** What the webview reported against its content security policy. */
  readonly violations: readonly string[];
  close(): Promise<void>;
}

/**
 * A VS Code of its own, with the built extension, showing one file. `files` are written into the
 * workspace beside the samples, by name. With `vsix`, that file is installed into VS Code and the
 * extension runs as installed, not from this folder. Without a `version` it is the pinned VS Code, or
 * the one at `CARTOUCHE_VSCODE_PATH`; with one, that version is downloaded. A start that fails ends
 * what it started and leaves no folder.
 */
export async function startVsCode(
  file: string,
  settings: Readonly<Record<string, unknown>> = {},
  files: Readonly<Record<string, string>> = {},
  vsix?: string,
  version?: string,
): Promise<VsCode> {
  const executablePath =
    (version === undefined ? process.env['CARTOUCHE_VSCODE_PATH'] : undefined) ??
    (await downloadAndUnzipVSCode({
      version: version ?? VSCODE_VERSION,
      cachePath: join(extension, '.vscode-test'),
    }));
  const root = mkdtempSync(join(tmpdir(), 'cartouche-vscode-'));
  let end: (() => Promise<void>) | undefined;
  const close = async () => {
    // Closing the window would ask about unsaved changes; this ends VS Code at once.
    await end?.();
    rmSync(root, { recursive: true, force: true });
  };
  try {
    const folder = join(root, 'workspace');
    cpSync(samples, folder, { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
    const user = join(root, 'user-data', 'User');
    mkdirSync(user, { recursive: true });
    writeFileSync(join(user, 'settings.json'), JSON.stringify({ ...SETTINGS, ...settings }));
    const extensions = join(root, 'extensions');
    const profile = [
      `--user-data-dir=${join(root, 'user-data')}`,
      `--extensions-dir=${extensions}`,
    ];
    // VS Code leaves a folder for its sockets in the temp directory, so it gets one that is removed with the rest.
    const env = { ...process.env, TMPDIR: root } as Record<string, string>;
    delete env['ELECTRON_RUN_AS_NODE'];
    if (vsix) install(executablePath, profile, vsix, env);

    const application = await _electron.launch({
      executablePath,
      env,
      // Without this, Playwright puts a directory into the temp directory and removes it only after it
      // reported the app as closed, so the worker can end first and leave it there.
      artifactsDir: join(root, 'artifacts'),
      args: [
        '--no-sandbox',
        '--disable-gpu',
        '--disable-updates',
        '--skip-welcome',
        '--skip-release-notes',
        ...(vsix ? [] : ['--disable-extensions', `--extensionDevelopmentPath=${extension}`]),
        ...profile,
        folder,
      ],
    });
    end = ending(application);
    const window = await application.firstWindow();
    const violations: string[] = [];
    window.on('console', (message) => {
      if (/content security policy/i.test(message.text())) violations.push(message.text());
    });
    // A file named on the command line opens before the extension is known, as plain text.
    if (vsix) {
      await offered(window, 'Cartouche: New Diagram…');
    } else {
      // This notice of VS Code comes once the extensions are known.
      await window
        .getByText('All installed extensions are temporarily disabled.', { exact: true })
        .waitFor();
    }
    // Exact: the name of a fixture can be part of the name of a sample, as `launch.mindmap.yaml` is.
    const entry = window
      .locator('.explorer-viewlet')
      .getByRole('treeitem', { name: file, exact: true });
    await scrollTo(window, entry);
    if (DIAGRAM.test(file) && settings['cartouche.defaultView'] !== 'text') {
      await openAsDiagram(window, entry);
    } else {
      await entry.dblclick();
    }
    return {
      version: await application.evaluate(({ app }) => app.getVersion()),
      window,
      application,
      folder,
      extensions,
      violations,
      close,
    };
  } catch (error) {
    // The test fails with the error of the start, also when ending what it started fails too.
    await close().catch((failure: unknown) => console.warn('VS Code was not cleaned up', failure));
    throw error;
  }
}

function install(
  executablePath: string,
  profile: readonly string[],
  vsix: string,
  env: Record<string, string>,
): void {
  const [cli, ...args] = resolveCliArgsFromVSCodeExecutablePath(executablePath, {
    reuseMachineInstall: true,
  });
  execFileSync(cli!, [...args, ...profile, '--install-extension', vsix], {
    env,
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });
}

/** Waits until the command palette offers a command, which it does once its extension is known. */
export async function offered(window: Page, title: string): Promise<void> {
  await window.locator('.explorer-viewlet').waitFor();
  await expect(async () => {
    await window.keyboard.press('Escape');
    await expect(window.locator('.quick-input-widget')).toBeHidden({ timeout: 1000 });
    await window.keyboard.press('F1');
    await window.locator('.quick-input-widget input').fill(`>${title}`);
    await expect(
      window.locator('.quick-input-list .monaco-list-row', { hasText: title }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass();
  await window.keyboard.press('Escape');
  await expect(window.locator('.quick-input-widget')).toBeHidden();
}

/**
 * Scrolls the explorer to a file, above or below what it shows. It only has the rows in view, and the
 * samples are more than it shows.
 */
export async function scrollTo(window: Page, entry: Locator): Promise<void> {
  const tree = window.locator('.explorer-viewlet').getByRole('tree');
  await tree.getByRole('treeitem').first().waitFor();
  await tree.hover();
  // To the top, from where the search only has to go down.
  if (!(await entry.isVisible())) await window.mouse.wheel(0, -100_000);
  await expect(async () => {
    if (!(await entry.isVisible())) await window.mouse.wheel(0, 200);
    await expect(entry).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 30_000 });
}

/**
 * Opens a file as a diagram. VS Code can know an extension before it knows its editor, and the file
 * then opens as plain text and stays so. It is closed and opened again.
 */
export async function openAsDiagram(window: Page, entry: Locator): Promise<void> {
  const webview = window.locator('iframe.webview');
  const text = window.locator('.editor-instance .monaco-editor');
  await expect(async () => {
    await entry.dblclick();
    await expect(webview.or(text).first()).toBeVisible({ timeout: 10_000 });
    if (await text.isVisible()) {
      await command(window, 'View: Close All Editors');
      await expect(text).toBeHidden();
      throw new Error('the file opened as text');
    }
  }).toPass({ timeout: 30_000 });
}

/**
 * How to end this VS Code. To be asked right after the launch: once it has closed by itself, Playwright
 * no longer names its process, and `close` does not come a second time.
 *
 * VS Code 1.100.0 sometimes does not count as closed after it was told to exit (CI, 2026-12-26), as
 * when a process of it stays behind or keeps its output open. Then everything it started is killed and
 * its output let go, so that the test ends.
 */
function ending(application: ElectronApplication): () => Promise<void> {
  const child = application.process();
  let closed = false;
  const gone = new Promise<void>((resolve) =>
    application.once('close', () => {
      closed = true;
      resolve();
    }),
  );
  return async () => {
    // Not awaited: a VS Code that hangs does not answer either.
    void application.evaluate(({ app }) => app.exit(0)).catch(() => undefined);
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([gone, new Promise((resolve) => (timer = setTimeout(resolve, 10_000)))]);
    clearTimeout(timer);
    if (closed) return;
    console.warn(
      `VS Code did not close (exit code ${child.exitCode}, signal ${child.signalCode}); it is killed`,
    );
    try {
      // Playwright starts it as the leader of a process group, except on Windows.
      if (process.platform === 'win32') child.kill('SIGKILL');
      else process.kill(-child.pid!, 'SIGKILL');
    } catch {
      // Nothing of the group is left.
    }
    for (const stream of child.stdio) stream?.destroy();
    await gone;
  };
}

/** The page inside the webview of the editor that is shown. */
export function diagram(window: Page): FrameLocator {
  return window.frameLocator('iframe.webview.ready:visible').frameLocator('iframe#active-frame');
}

/** Runs a command by its title in the command palette. */
export async function command(window: Page, title: string): Promise<void> {
  // A picker that is still closing is the same element.
  await expect(window.locator('.quick-input-widget')).toBeHidden();
  await window.keyboard.press('F1');
  const input = window.locator('.quick-input-widget input');
  await input.fill(`>${title}`);
  await window.locator('.quick-input-list .monaco-list-row', { hasText: title }).first().click();
}

/** Opens a file of the folder by its whole name, wherever the explorer is scrolled to. */
export async function quickOpen(window: Page, file: string): Promise<void> {
  // A picker that is still closing is the same element.
  await expect(window.locator('.quick-input-widget')).toBeHidden();
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+p' : 'Control+p');
  await window.locator('.quick-input-widget input').fill(file);
  // The whole name, as that of a file can be part of the name of another one.
  const name = new RegExp(`^${file.replaceAll('.', '\\.')}$`);
  await window
    .locator('.quick-input-list .monaco-list-row')
    .filter({ has: window.locator('.label-name', { hasText: name }) })
    .first()
    .click();
}

/** Picks an entry in the picker a command has opened over a diagram, which then has the focus again. */
export async function pick(window: Page, label: string): Promise<void> {
  await window.locator('.quick-input-widget input').fill(label);
  await window.locator('.quick-input-list .monaco-list-row', { hasText: label }).first().click();
  await expect(window.locator('.quick-input-widget')).toBeHidden();
  // VS Code gives the focus back to the frame of the webview at once, and to the page inside by a
  // message. A command palette opened between the two is closed when the page takes the focus.
  await expect
    .poll(() =>
      diagram(window)
        .locator('html')
        .evaluate(() => document.hasFocus()),
    )
    .toBe(true);
}
