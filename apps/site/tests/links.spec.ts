import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { PAGE_PATTERN, pageId, routeOf, titleOf } from '../src/lib/pages';
import { remarkSite } from '../src/lib/remark-site';
import { isSchema, repoFilesOnDisk, siteLink } from '../src/lib/repo-links';
import { baseOf, guidePages, isApp, NAV, OPEN_CURRENT_GROUP, sidebarOf } from '../src/lib/sidebar';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const files = repoFilesOnDisk(repo);
const base = '/cartouche/';
const link = (href: string, page = 'guide/getting-started.md') => siteLink(href, page, files, base);

describe('the links of a page', () => {
  it('lead to pages of the site, or to GitHub', () => {
    expect(link('getting-started.md#check-it')).toBe('/cartouche/guide/getting-started/#check-it');
    expect(link('README.md')).toBe('/cartouche/guide/');
    expect(link('../specs/class-diagram-format.md')).toBe('/cartouche/specs/class-diagram-format/');
    expect(link('../examples/place-order.uml.yaml')).toBe(
      'https://github.com/GravionLabs/cartouche/blob/main/docs/examples/place-order.uml.yaml',
    );
    expect(link('../examples/')).toBe(
      'https://github.com/GravionLabs/cartouche/tree/main/docs/examples',
    );
    expect(link('/app/')).toBe('/cartouche/app/');
    expect(link('https://pnpm.io/')).toBe('https://pnpm.io/');
  });

  it('lead to the schemas the site serves', () => {
    const address = link('er-diagram.schema.json', 'specs/er-diagram-format.md');
    expect(address).toBe('/cartouche/schemas/er-diagram.schema.json');
    expect(isSchema(address, base)).toBe(true);
    expect(isSchema('/cartouche/specs/er-diagram-format/', base)).toBe(false);
    expect(link('missing.schema.json', 'specs/er-diagram-format.md')).toBe('missing.schema.json');
  });

  it('stay when they lead nowhere, so that the link check fails', () => {
    expect(link('missing.md')).toBe('missing.md');
  });

  it('include those of the hero and the cards in what the link check reads', () => {
    const frontmatter: Record<string, unknown> = {
      hero: { actions: [{ link: '/app/' }] },
      features: [{ link: '/guide/' }, {}],
    };
    remarkSite({ repoRoot: repo, base })(
      { type: 'root' },
      { path: `${repo}docs/index.md`, data: { astro: { frontmatter } } },
    );
    expect(frontmatter['slug']).toBe('/');
    expect(frontmatter['hero']).toEqual({
      actions: [{ link: '/cartouche/app/' }, { link: '/cartouche/guide/' }],
    });
  });

  it('fail on a picture that is not there', () => {
    const plugin = remarkSite({ repoRoot: repo, base });
    const tree = { type: 'root', children: [{ type: 'image', url: '../images/none.svg' }] };
    expect(() => plugin(tree, { path: `${repo}docs/guide/getting-started.md` })).toThrow(
      'does not exist',
    );
  });
});

describe('the navigation', () => {
  const readme = readFileSync(`${repo}docs/guide/README.md`, 'utf8');

  const SAMPLES = 'https://gravionlabs.github.io/cartouche/samples/';
  const overview = (...lines: string[]) => ['# Guide', 'Text [a](a.md).', ...lines].join('\n');

  it('makes the sidebar from the groups of the overview, in their order', () => {
    const text = overview(
      '## Start',
      '- [Install](install.md): the parts.',
      '## Empty',
      '## Reference',
      `- [Samples](${SAMPLES}): pictures.`,
      '- [Format](../specs/c4-diagram-format.md#fields): fields.',
      '- [Elsewhere](https://pnpm.io/): no page.',
    );
    expect(sidebarOf(text)).toEqual([
      {
        label: 'Start',
        collapsed: false,
        items: [
          { label: 'Overview', link: '/guide/' },
          { label: 'Install', link: '/guide/install/' },
        ],
      },
      {
        label: 'Reference',
        collapsed: true,
        items: [
          { label: 'Samples', link: '/samples/' },
          { label: 'Format', link: '/specs/c4-diagram-format/' },
        ],
      },
    ]);
    expect(sidebarOf('')).toEqual([]);
  });

  it('fails on a page in no group, or in two', () => {
    expect(() => sidebarOf(overview('- [Install](install.md)', '## Start'))).toThrow(
      '/guide/install/ in no group',
    );
    const twice = overview('## Start', '- [A](a.md)', '## Editor', '- [A again](a.md#b)');
    expect(() => sidebarOf(twice)).toThrow('/guide/a/ twice');
  });

  it('has every page of the guide and every file format in a group', () => {
    const pages = readdirSync(`${repo}docs/guide`)
      .filter((file) => file.endsWith('.md') && file !== 'README.md')
      .map((file) => routeOf(`guide/${file}`));
    expect(
      guidePages(readme)
        .map(({ link }) => link)
        .sort(),
    ).toEqual(pages.sort());
    const links = sidebarOf(readme).flatMap(({ items }) => items.map(({ link }) => link));
    const formats = PAGE_PATTERN.filter((page) => page.startsWith('specs/')).map(routeOf);
    expect(links).toEqual(expect.arrayContaining(formats));
  });

  it('has the groups of the guide', () => {
    expect(sidebarOf(readme).map(({ label }) => label)).toEqual([
      'Start',
      'Diagrams',
      'Editor',
      'Automate',
      'Reference',
    ]);
  });

  it('opens every group around the link of the open page', () => {
    const outer = { open: false, parentElement: null };
    const inner = { open: false, parentElement: { closest: () => outer } };
    const current = { parentElement: { closest: () => inner } };
    let loaded = () => {};
    runInNewContext(OPEN_CURRENT_GROUP, {
      addEventListener: (_: string, listener: () => void) => (loaded = listener),
      document: { querySelector: () => current },
    });
    loaded();
    expect([inner.open, outer.open]).toEqual([true, true]);
  });

  // The link check does not see the header and the sidebar.
  it('leads to pages that exist', () => {
    const links = [
      ...NAV.filter(({ link }) => link !== '/app/').map(({ link }) => link),
      ...sidebarOf(readme).flatMap(({ items }) => items.map(({ link }) => link)),
    ];
    // The samples are the one page that is not in `docs`.
    expect(links).toContain('/samples/');
    expect(existsSync(`${repo}apps/site/src/pages/samples.astro`)).toBe(true);
    for (const address of links.filter((link) => link !== '/samples/')) {
      const path = address.replace(/^\/|\/$/g, '');
      const found = [`${path}.md`, `${path}/README.md`].filter((entry) =>
        existsSync(`${repo}docs/${entry}`),
      );
      expect(found.map(routeOf)).toEqual([address]);
    }
  });

  it('knows base path, app, ids and titles', () => {
    expect(baseOf()).toBe('/cartouche/');
    expect(baseOf('x')).toBe('/x/');
    expect(baseOf('/')).toBe('/');
    expect(isApp('/cartouche/app/?a=1', base)).toBe(true);
    expect(isApp('/cartouche/app/missing', base)).toBe(false);
    expect(pageId('guide/README.md')).toBe('guide/index');
    expect(titleOf('# The `x`\n')).toBe('The x');
  });
});
