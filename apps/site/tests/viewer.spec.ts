import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { repoFilesOnDisk, siteLink } from '../src/lib/repo-links';
import { readSamples } from '../src/lib/samples';
import { guideGroups } from '../src/lib/sidebar';
import { connectDemo, demoSamples } from '../src/lib/viewer-demo';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');
const DEMO = 'https://gravionlabs.github.io/cartouche/viewer-demo/';

describe('the page of the viewer', () => {
  const page = read('docs/guide/viewer.md');

  it('is in the group Automate of the guide and of the sidebar', () => {
    const automate = guideGroups(read('docs/guide/README.md')).find(
      ({ label }) => label === 'Automate',
    );
    expect(automate?.items).toContainEqual({ text: 'The viewer', link: '/guide/viewer/' });
  });

  it('links the demo and the tables of the README, without repeating them', () => {
    expect(page).toContain(`(${DEMO})`);
    const href = /\((\.\.\/\.\.\/packages\/cartouche\/README\.md#viewer)\)/.exec(page)![1]!;
    expect(siteLink(href, 'guide/viewer.md', repoFilesOnDisk(repo), '/cartouche/')).toBe(
      'https://github.com/GravionLabs/cartouche/blob/main/packages/cartouche/README.md#viewer',
    );
    expect(page).not.toMatch(/^\|/m);
  });
});

describe('the demo of the viewer', () => {
  const demo = read('apps/site/src/pages/viewer-demo.astro');

  it('links the page of the guide below the base', () => {
    expect(demo).toContain('href={`${base}/guide/viewer/`}');
  });

  it('is the only page that loads the script of the viewer', () => {
    const source = `${repo}apps/site/src`;
    const loading = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter(
      (file) =>
        /\.(astro|ts)$/.test(file) &&
        /from '@gravionlabs\/cartouche\/viewer'/.test(readFileSync(`${source}/${file}`, 'utf8')),
    );
    expect(loading.map((file) => file.replaceAll('\\', '/'))).toEqual(['pages/viewer-demo.astro']);
  });

  it('offers a sample of each kind that has one, from the folder of the samples', () => {
    const offered = demoSamples(readSamples(repo));
    expect(offered.length).toBeGreaterThanOrEqual(2);
    expect(new Set(offered.map(({ text }) => text.split('\n')[0])).size).toBe(offered.length);
    expect(offered[0]!.label).toMatch(/^Class diagrams: /);
    expect(demoSamples([])).toEqual([]);
  });

  function connected(theme: string | undefined) {
    const diagram = Object.assign(new EventTarget(), {
      source: 'first' as string | null,
      theme: null as string | null,
    });
    const choice = Object.assign(new EventTarget(), { value: 'first' });
    const picked = { textContent: 'Nothing is picked.' as string | null };
    const site = { theme, changed: () => {} };
    connectDemo({
      diagram,
      choice,
      picked,
      siteTheme: () => site.theme,
      onSiteTheme: (changed) => (site.changed = changed),
    });
    const select = (selection: unknown) =>
      diagram.dispatchEvent(new CustomEvent('select', { detail: { selection } }));
    return { diagram, choice, picked, site, select };
  }

  it('is light or dark as the site is, also after its switch', () => {
    const { diagram, site } = connected('dark');
    expect(diagram.theme).toBe('dark');
    site.theme = 'light';
    site.changed();
    expect(diagram.theme).toBe('light');
    expect(connected(undefined).diagram.theme).toBe('light');
  });

  it('shows the picked element as text', () => {
    const { picked, select } = connected('light');
    select({ id: 'customer', path: ['classes', 0] });
    expect(picked.textContent).toBe('Picked: customer (classes.0)');
    select(null);
    expect(picked.textContent).toBe('Nothing is picked.');
  });

  it('draws the chosen sample, with nothing picked', () => {
    const { diagram, choice, picked, select } = connected('light');
    select({ id: 'customer', path: ['classes', 0] });
    choice.value = 'second';
    choice.dispatchEvent(new Event('change'));
    expect(diagram.source).toBe('second');
    expect(picked.textContent).toBe('Nothing is picked.');
  });
});
