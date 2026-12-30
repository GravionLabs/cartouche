// Opening C# files: the parser is found below the address of the page, also below a path and under the policy of the
// container, and is loaded only then.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const ORDER = `namespace Shop;

public class Order
{
    public Line[] Lines { get; }
    public decimal Total() => 0;
}

public delegate void Changed(Order order);
`;
const LINE = `namespace Shop;

public class Line
{
    public int Count;
}
`;
/** A text that only the code of packages/code has. */
const CODE_PACKAGE = 'its language is not one that is read';

async function openCode(page: Page): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-file="open"]').first().click();
  const picked = await chooser;
  expect(await picked.element().getAttribute('accept')).toContain('.cs');
  await picked.setFiles(
    [
      { name: 'Order.cs', content: ORDER },
      { name: 'Line.cs', content: LINE },
    ].map(({ name, content }) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) })),
  );
  await expect(page.locator('cx-class-canvas .name')).toHaveText(['Line', 'Order']);
}

test('C# files open as one new, unsaved class diagram, and load the parser only then', async ({
  page,
}) => {
  const wasm: string[] = [];
  const scripts: Promise<string>[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname.endsWith('.wasm')) wasm.push(pathname);
    if (pathname.endsWith('.js')) scripts.push(response.text());
  });
  const readsCode = async () =>
    (await Promise.all(scripts)).some((script) => script.includes(CODE_PACKAGE));
  // Once more, with the listener; and with a class diagram, whose editor is then loaded.
  await page.reload();
  await page.locator('[data-file="new"]').first().click();
  await page.getByRole('button', { name: 'Empty class diagram' }).click();
  await expect(page.locator('cx-class-canvas')).toBeVisible();
  expect(wasm).toEqual([]);
  expect(await readsCode()).toBe(false);

  await openCode(page);

  expect(wasm.sort()).toEqual(['/wasm/tree-sitter-c_sharp.wasm', '/wasm/web-tree-sitter.wasm']);
  expect(await readsCode()).toBe(true);
  const canvas = page.locator('cx-class-canvas');
  await expect(canvas).toContainText('Count');
  await expect(canvas).toContainText('Total');
  await expect(canvas).toContainText('Lines');
  await expect(page.locator('app-notice-toasts .hx-toast-detail')).toContainText('Order.cs:9: ');
  const tab = page.locator('cx-document-tabs [role=tab]', { hasText: 'Order' });
  await expect(tab.locator('.hx-tab-bar-modified')).toBeVisible();

  const started = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+s');
  expect((await started).suggestedFilename()).toBe('Order.uml.yaml');
});

test('C# files open below a path and under the policy of the container', async ({
  page,
  appUrl,
}) => {
  const dockerfile = await readFile(join(import.meta.dirname, '../../../Dockerfile'), 'utf8');
  const policy = /Content-Security-Policy "([^"]*)"/.exec(dockerfile)![1]!;
  const below = `${appUrl}cartouche/`;
  const wasm: string[] = [];
  await page.route(`${appUrl}**`, async (route) => {
    const url = route.request().url();
    // Nothing is there beside the path.
    if (!url.startsWith(below)) return route.fulfill({ status: 404 });
    if (url.endsWith('.wasm')) wasm.push(url.slice(below.length));
    const response = await route.fetch({ url: url.replace(below, appUrl) });
    const headers: Record<string, string> = {
      ...response.headers(),
      'content-security-policy': policy,
    };
    if (!headers['content-type']?.startsWith('text/html')) {
      return route.fulfill({ response, headers });
    }
    const html = await response.text();
    const body = html.replace('<base href="/"', '<base href="/cartouche/"');
    expect(body).not.toBe(html);
    return route.fulfill({ response, headers, body });
  });
  await page.goto(below);

  await openCode(page);

  expect(wasm.sort()).toEqual(['wasm/tree-sitter-c_sharp.wasm', 'wasm/web-tree-sitter.wasm']);
});
