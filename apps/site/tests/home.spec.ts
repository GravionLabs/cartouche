import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HERO_PICTURE, heroHtml, heroPictures } from '../src/lib/hero';
import { kindRegistry } from '../src/lib/kinds';
import { isSitePage } from '../src/lib/pages';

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

  it('shows the picture beside the text, in a window frame', () => {
    expect(values('backdrop')).toEqual(['true']);
    expect(values('frame')).toEqual(['true']);
  });

  const section = (heading: string) => body.split(`## ${heading}\n`)[1]?.split('\n## ')[0] ?? '';

  it('has two sections below, the diagrams and the installation', () => {
    expect([...body.matchAll(/^## (.+)$/gm)].map(([, heading]) => heading)).toEqual([
      'Diagrams',
      'Install',
    ]);
  });

  it('links each registered kind to a page of the guide', () => {
    const pages = [...section('Diagrams').matchAll(/\]\((guide\/[\w-]+\.md)\)/g)].map(
      ([, page]) => `docs/${page}`,
    );
    expect(pages).toHaveLength(kindRegistry.all().length);
    expect(new Set(pages).size).toBe(pages.length);
    for (const page of pages) {
      expect(isSitePage(page)).toBe(true);
      expect(existsSync(`${repo}${page}`)).toBe(true);
    }
  });

  it('lists each way to run Cartouche, with a link to the guide', () => {
    const install = section('Install');
    expect(
      [...install.matchAll(/^- \*\*([^*:]+?)(?: extension| app)?:?\*\*/gm)].map(([, way]) => way),
    ).toEqual(['Browser', 'VS Code', 'Desktop', 'Command line', 'Container']);
    const links = [...install.matchAll(/\]\((guide\/[\w-]+\.md)(?:#([\w-]+))?\)/g)];
    expect(links).toHaveLength(5);
    for (const [, page, anchor] of links) {
      const anchors = [...read(`docs/${page}`).matchAll(/^##+ (.+)$/gm)].map(([, heading]) =>
        heading!.toLowerCase().replaceAll(' ', '-'),
      );
      // A link without an anchor leads to the page, which `read` found.
      expect(['', ...anchors]).toContain(anchor ?? '');
    }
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

  it('are both in the html of the hero', () => {
    const html = heroHtml('/cartouche/');
    for (const { src, className } of pictures) {
      expect(html).toContain(`<img class="${className}" src="${src}"`);
    }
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
