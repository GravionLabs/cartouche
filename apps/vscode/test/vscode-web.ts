import { chromium, type Page } from '@playwright/test';
import { open } from '@vscode/test-web';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { offered, VSCODE_VERSION } from './vscode';

const extension = fileURLToPath(new URL('..', import.meta.url));

/** In the workspace, as VS Code for the Web saves by itself unless it is told not to. */
const SETTINGS = {
  'chat.disableAIFeatures': true,
  'files.autoSave': 'off',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'workbench.startupEditor': 'none',
  'workbench.tips.enabled': false,
};

export interface VsCodeWeb {
  readonly window: Page;
  /** What was reported against a content security policy. */
  readonly violations: readonly string[];
  close(): Promise<void>;
}

/**
 * VS Code for the Web of the pinned version in a Chromium, with the built extension and a virtual
 * workspace that holds `files`, by name. The tool keeps in memory what is written to the workspace,
 * so nothing of it reaches the disk.
 */
export async function startVsCodeWeb(files: Readonly<Record<string, string>>): Promise<VsCodeWeb> {
  const commit = await commitOf(VSCODE_VERSION);
  const root = mkdtempSync(join(tmpdir(), 'cartouche-vscode-web-'));
  const ends: (() => unknown)[] = [() => rmSync(root, { recursive: true, force: true })];
  const close = async () => {
    for (const end of ends.splice(0).reverse()) await end();
  };
  try {
    for (const [name, text] of Object.entries({
      ...files,
      '.vscode/settings.json': JSON.stringify(SETTINGS),
    })) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    const port = await freePort();
    const server = await open({
      browserType: 'none',
      quality: 'stable',
      commit,
      port,
      extensionDevelopmentPath: extension,
      folderPath: root,
      // A folder of its own: the tool empties it before it downloads.
      testRunnerDataDir: join(extension, '.vscode-test', 'web'),
    });
    ends.push(() => server.dispose());
    const browser = await chromium.launch();
    ends.push(() => browser.close());
    const window = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const violations: string[] = [];
    window.on('console', (message) => {
      if (/content security policy/i.test(message.text())) violations.push(message.text());
    });
    await window.goto(`http://localhost:${port}`);
    await offered(window, 'Cartouche: New Diagram…');
    return { window, violations, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** The commit of a released version, which the tool takes in place of the version. */
async function commitOf(version: string): Promise<string> {
  const url = `https://update.code.visualstudio.com/${version}/web-standalone/stable`;
  const response = await fetch(url, { method: 'HEAD', redirect: 'manual' });
  const commit = /\/([0-9a-f]{40})\//.exec(response.headers.get('location') ?? '')?.[1];
  if (!commit) throw new Error(`${url} names no commit (status ${response.status})`);
  return commit;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, 'localhost', () => {
      const address = server.address();
      server.close(() => resolve((address as { port: number }).port));
    });
  });
}
