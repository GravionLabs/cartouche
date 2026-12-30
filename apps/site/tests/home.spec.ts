import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { galleryEntries, NOT_YET_PICTURED } from '../src/lib/gallery';
import { HERO_PICTURE, heroPictures } from '../src/lib/hero';
import { kindRegistry } from '../src/lib/kinds';
import { isSitePage } from '../src/lib/pages';
import { drawSamples } from '../src/lib/pictures';
import { readSamples } from '../src/lib/samples';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');

const [, frontmatter = '', body = ''] = read('docs/index.md').split(/^---$/m);
const values = (key: string) =>
  [...frontmatter.matchAll(new RegExp(`^ +(?:- )?${key}: (.+)$`, 'gm'))].map(([, value]) => value!);

describe('the start page', () => {
  it('has the headline and one sentence as tagline', () => {
    expect(values('text')[0]).toBe('Draw diagrams. Review them like code.');
    const [tagline = ''] = values('tagline');
    expect(tagline.split(/(?<=[.!?])\s+/)).toHaveLength(1);
    for (const word of ['visual editor', 'yaml', 'git', 'open-source']) {
      expect(tagline.toLowerCase()).toContain(word);
    }
  });

  it('has two buttons, the demo first', () => {
    expect(values('text').slice(1)).toEqual(['Try the editor', 'Install']);
    expect(values('variant')[0]).toBe('primary');
  });

  it('has at most four feature cards of at most two sentences', () => {
    expect(values('title').length).toBeLessThanOrEqual(4);
    expect(values('link')).toContain('/guide/reviews/');
    for (const details of values('details')) {
      expect(details.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(2);
    }
  });

  it('has one line below, on where Cartouche runs, with a link to the guide for each', () => {
    expect(body.trim().split('\n')).toHaveLength(1);
    const links = [...body.matchAll(/\[([^\]]+)\]\((guide\/[\w-]+\.md)(?:#([\w-]+))?\)/g)];
    expect(links.map(([, text]) => text)).toEqual([
      'browser',
      'VS Code',
      'desktop app',
      'command line',
      'container',
    ]);
    for (const [, , page, anchor] of links) {
      const anchors = [...read(`docs/${page}`).matchAll(/^##+ (.+)$/gm)].map(([, heading]) =>
        heading!.toLowerCase().replaceAll(' ', '-'),
      );
      // A link without an anchor leads to the page, which `read` found.
      expect(['', ...anchors]).toContain(anchor ?? '');
    }
  });
});

describe('the gallery of the kinds', () => {
  const samples = readSamples(repo);
  const entries = galleryEntries(kindRegistry.all(), samples);

  it('has each registered kind once, but for those not yet pictured', () => {
    const registered = kindRegistry.all().map(({ id }) => id);
    expect(entries.map(({ kind }) => kind)).toEqual(
      registered.filter((id) => !NOT_YET_PICTURED.includes(id)),
    );
    expect(new Set(entries.map(({ name }) => name)).size).toBe(entries.length);
  });

  it('links each kind to a page of the guide', () => {
    for (const { guide } of entries) {
      const file = `docs${guide.replace(/\/$/, '')}.md`;
      expect(isSitePage(file)).toBe(true);
      expect(existsSync(`${repo}${file}`)).toBe(true);
    }
  });

  it('pictures a sample of the kind, in both themes', () => {
    const pictures = drawSamples(repo);
    for (const { kind, sample } of entries) {
      expect(samples.find(({ id }) => id === sample)?.kind).toBe(kind);
      expect(pictures.has(`samples/${sample}-light.svg`)).toBe(true);
      expect(pictures.has(`samples/${sample}-dark.svg`)).toBe(true);
    }
  });

  it('takes the first sample of a kind, in the order of the kinds', () => {
    const picked = galleryEntries(
      [{ id: 'mindmap' }, { id: 'flowchart' }],
      [
        { id: 'f', kind: 'flowchart' },
        { id: 'a', kind: 'mindmap' },
        { id: 'b', kind: 'mindmap' },
      ],
    );
    expect(picked.map(({ sample }) => sample)).toEqual(['a', 'f']);
  });

  it('leaves out only kinds that are registered and have no sample', () => {
    const registered = kindRegistry.all().map(({ id }) => id);
    for (const id of NOT_YET_PICTURED) {
      expect(registered).toContain(id);
      expect(samples.filter(({ kind }) => kind === id)).toEqual([]);
    }
  });

  it('refuses a kind without a sample or a heading', () => {
    expect(() => galleryEntries([{ id: 'mindmap' }], [])).toThrow('no sample');
    expect(() => galleryEntries([{ id: 'new' }], [{ id: 'x', kind: 'new' }])).toThrow('no heading');
  });
});

describe('the picture of the hero', () => {
  const pictures = heroPictures('/cartouche/');

  it('is one per theme, under the base of the site', () => {
    expect(pictures.map(({ src, className }) => [src, className])).toEqual([
      ['/cartouche/images/guide/hero-light.png', 'dark:sl-hidden'],
      ['/cartouche/images/guide/hero-dark.png', 'light:sl-hidden'],
    ]);
    expect(HERO_PICTURE.alt).toContain('class diagram');
    expect(HERO_PICTURE.alt).toContain('YAML');
  });

  it('has the same alternative text in the README', () => {
    expect(read('README.md')).toContain(`alt="${HERO_PICTURE.alt}"`);
  });

  it.each(['light', 'dark'])('has the size the page gives it: %s', (theme) => {
    // Width and height stand in the IHDR chunk, right after the signature of a PNG.
    const png = readFileSync(`${repo}docs/images/guide/hero-${theme}.png`);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
      HERO_PICTURE.width,
      HERO_PICTURE.height,
    ]);
  });

  it.each(['light', 'dark'])('is at most 700 KB: %s', (theme) => {
    const { size } = statSync(`${repo}docs/images/guide/hero-${theme}.png`);
    expect(size).toBeLessThanOrEqual(700_000);
  });

  it('is the first picture of the README', () => {
    expect(/images\/guide\/[\w-]+\.png/.exec(read('README.md'))?.[0]).toBe(
      'images/guide/hero-dark.png',
    );
  });
});
