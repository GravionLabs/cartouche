import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pageId, routeOf, titleOf } from '../src/lib/pages';
import { remarkSite } from '../src/lib/remark-site';
import { isSchema, repoFilesOnDisk, siteLink } from '../src/lib/repo-links';
import { baseOf, guidePages, isApp, NAV, sidebarOf } from '../src/lib/sidebar';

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

  it('takes the sidebar from the list of the guide', () => {
    expect(guidePages(readme)[0]).toEqual({
      text: 'Getting started',
      link: '/guide/getting-started/',
    });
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
