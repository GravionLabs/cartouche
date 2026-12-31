import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sidebarOf } from '../src/lib/sidebar';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');
const PAGE = 'docs/guide/stability.md';

describe('the page on stability', () => {
  it('is in the sidebar, in the group Start', () => {
    const [start] = sidebarOf(read('docs/guide/README.md'));
    expect(start?.label).toBe('Start');
    expect(start?.items).toContainEqual({
      label: 'What stays stable',
      link: '/guide/stability/',
    });
  });

  it.each([
    ['README.md', '](docs/guide/stability.md)'],
    ['docs/guide/README.md', '](stability.md)'],
    // The README of the package is also read on npm, where a relative link leads nowhere.
    [
      'packages/cartouche/README.md',
      '](https://github.com/GravionLabs/cartouche/blob/main/docs/guide/stability.md)',
    ],
  ])('is linked from %s', (file, link) => {
    expect(read(file)).toContain(link);
  });

  it('names the oldest platforms as the packages ask for them', () => {
    const manifest = (path: string) => JSON.parse(read(path));
    const { engines, peerDependencies } = manifest('packages/cartouche/package.json');
    const vscode = manifest('apps/vscode/package.json').engines.vscode;
    const oldest = (range: string) => range.replace(/^(>=|\^)/, '').replace(/(\.0)+$/, '');
    const page = read(PAGE);
    expect(page).toContain(`| Node.js | ${oldest(engines.node)} |`);
    expect(page).toContain(`| Angular | ${oldest(peerDependencies['@angular/core'])} |`);
    expect(page).toContain(`| VS Code | ${oldest(vscode)} |`);
  });

  it('promises the ids of the extension and leaves nothing open', () => {
    expect(read(PAGE)).toContain('(vscode.md#ids) `cartouche.diagram`');
    expect(read(PAGE)).not.toMatch(/not settled/i);
  });

  // The link check of the site sees no file of the repository that is not a page.
  it('links only files that exist', () => {
    const links = [...read(PAGE).matchAll(/\]\(((?!https:|#)[^)#]+)/g)].map(([, href]) =>
      posix.join('docs/guide', href!),
    );
    expect(links).toContain('packages/cartouche/README.md');
    expect(links.filter((path) => !existsSync(`${repo}${path}`))).toEqual([]);
  });
});
