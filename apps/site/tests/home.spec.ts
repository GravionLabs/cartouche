import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HERO_PICTURE, heroPictures } from '../src/lib/hero';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');

const [, frontmatter = '', body = ''] = read('docs/index.md').split(/^---$/m);
const values = (key: string) =>
  [...frontmatter.matchAll(new RegExp(`^ +(?:- )?${key}: (.+)$`, 'gm'))].map(([, value]) => value!);

describe('the start page', () => {
  it('has nothing below the hero and the feature cards', () => {
    expect(body.trim()).toBe('');
  });

  it('names mind maps and flowcharts in the headline and the tagline', () => {
    expect(values('text')[0]).toContain('mind maps');
    expect(values('tagline')[0]).toContain('mind maps');
    expect(values('text')[0]).toContain('flowcharts');
    expect(values('tagline')[0]).toContain('flowcharts');
  });

  it('has the demo first, then the install and the guide', () => {
    expect(values('text').slice(-3)).toEqual(['Try the editor', 'Install', 'Read the guide']);
  });

  it('has seventeen feature cards of at most two sentences', () => {
    expect(values('title')).toEqual([
      'Editor in the browser',
      'Class diagrams',
      'Sequence diagrams',
      'State diagrams',
      'Activity diagrams',
      'Component diagrams',
      'Use case diagrams',
      'Deployment diagrams',
      'Entity-relationship diagrams',
      'C4 diagrams',
      'Mind maps',
      'Flowcharts',
      'Plain files',
      'Checks and pictures',
      'VS Code',
      'Desktop app',
      'Coding agents',
    ]);
    for (const details of values('details')) {
      expect(details.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(2);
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
