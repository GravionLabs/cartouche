// The page of the guide (docs/guide/viewer.md) as a reader builds it: the packed package in an empty
// project, the `index.html` and `main.js` of the guide, bundled, with a sample as its diagram.

import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { installPacked, packageDir } from '../pack';

const ORIGIN = 'http://cartouche.test';
const TYPES: Record<string, string> = {
  '/index.html': 'text/html',
  '/bundle.js': 'text/javascript',
  '/shop.uml.yaml': 'text/yaml',
};

const guide = readFileSync(join(packageDir, '../../docs/guide/viewer.md'), 'utf8');
/** The first block of the guide in this language. */
const block = (language: string) =>
  new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\`$`, 'm').exec(guide)![1]!;

let project: string;

test.beforeAll(async () => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-browser-'));
  installPacked(project);
  writeFileSync(join(project, 'index.html'), block('html'));
  writeFileSync(join(project, 'main.js'), block('js'));
  copyFileSync(
    join(packageDir, '../../samples/shop-domain.uml.yaml'),
    join(project, 'shop.uml.yaml'),
  );
  await build({
    absWorkingDir: project,
    entryPoints: ['main.js'],
    bundle: true,
    format: 'esm',
    outfile: 'bundle.js',
    logLevel: 'silent',
  });
});

test.afterAll(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

test('the element of the packed package draws a sample', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const type = TYPES[pathname];
    return type
      ? route.fulfill({ contentType: type, body: readFileSync(join(project, pathname)) })
      : route.fulfill({ status: 404 });
  });

  await page.goto(`${ORIGIN}/index.html`);

  const element = page.locator('cartouche-diagram');
  await expect(element.locator('svg').getByText('Customer', { exact: true })).toBeVisible();
  await expect(element.getByRole('toolbar', { name: 'Zoom' })).toBeVisible();
  expect(errors).toEqual([]);
});
