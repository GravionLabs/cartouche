import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isSitePage } from '../src/lib/pages';
import { guidePages } from '../src/lib/sidebar';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');
const RELEASE = 'https://github.com/GravionLabs/cartouche/releases/latest';

describe('installing', () => {
  it('has a page of the site, in the sidebar, for each part of a release', () => {
    expect(isSitePage('docs/guide/install.md')).toBe(true);
    expect(guidePages(read('docs/guide/README.md'))).toContainEqual({
      text: 'Install',
      link: '/guide/install/',
    });
    const page = read('docs/guide/install.md');
    expect(page.match(/^## .+$/gm)).toEqual([
      '## Desktop app',
      '## VS Code extension',
      '## Command line',
      '## Container image',
    ]);
    for (const part of ['.dmg', '.vsix', 'cartouche.tgz', 'ghcr.io/gravionlabs/cartouche']) {
      expect(page).toContain(part);
    }
  });

  it('leads the start of the guide, without a clone or a build', () => {
    const page = read('docs/guide/getting-started.md');
    const start = page.slice(0, page.indexOf('## Write a diagram'));
    expect(start).toContain('(https://gravionlabs.github.io/cartouche/app/)');
    expect(start).toContain(RELEASE);
    expect(page).not.toMatch(/git clone|pnpm |packages\/cartouche/);
    expect(read('CONTRIBUTING.md')).toMatch(/git clone [^]*pnpm install[^]*pnpm build/);
  });

  it('is linked from the start page, which names no build of your own', () => {
    const home = read('docs/index.md');
    expect(home).toContain('link: /guide/install/\n');
    expect(home).not.toContain('build');
  });
});

describe('the documents', () => {
  it('name the diff command in the README', () => {
    expect(read('README.md')).toMatch(/^\| Command line \|.*`diff`/m);
  });

  it('list every package, app and decision in CONTRIBUTING', () => {
    const contributing = read('CONTRIBUTING.md');
    // An AGENTS.md holds the rules for the work in its folder and is no package and no decision.
    const list = (folder: string) =>
      readdirSync(`${repo}${folder}`).filter((name) => name !== 'AGENTS.md');
    for (const folder of ['packages', 'apps']) {
      for (const name of list(folder)) {
        expect(contributing).toContain(`| \`${folder}/${name}/\` |`);
      }
    }
    for (const adr of list('docs/adr')) {
      expect(contributing).toContain(`(docs/adr/${adr})`);
    }
  });

  it('say where the texts of state diagrams are edited', () => {
    const [, section = ''] = read('docs/guide/state-diagrams.md').split(
      '## Drawing with the keyboard',
    );
    const state = section.split('\n## ')[0];
    expect(state).toContain('activities are edited in the inspector');
    expect(state).toContain('`Enter` or `F2` edits its text on the line');
  });
});
