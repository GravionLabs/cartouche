import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { guidePages, sidebarOf } from '../src/lib/sidebar';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}${path}`, 'utf8');

const TOOLS = ['Mermaid', 'PlantUML', 'D2', 'LikeC4', 'Structurizr', 'draw.io', 'UMLet'];
const POINTS = [
  'Visual editing',
  'Stored file',
  'Kinds of diagram',
  'Checks',
  'Comparison of versions',
  'License',
];

/** The `## ` sections of the page, by heading. */
const sections = new Map(
  read('docs/guide/compare.md')
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [heading = '', ...lines] = section.split('\n');
      return [heading, lines.join('\n').trim()];
    }),
);

describe('the comparison with other tools', () => {
  it('is a page of the group Start', () => {
    const [start] = sidebarOf(read('docs/guide/README.md'));
    expect(start?.label).toBe('Start');
    expect(start?.items).toContainEqual({ label: 'Compare', link: '/guide/compare/' });
    expect(guidePages(read('docs/guide/README.md')).map(({ text }) => text)).toContain('Compare');
  });

  it.each(['Cartouche', ...TOOLS])('covers every point for %s', (tool) => {
    const points = [...(sections.get(tool) ?? '').matchAll(/^- \*\*(.+?):\*\*/gm)];
    expect(points.map(([, point]) => point)).toEqual(POINTS);
  });

  it.each(TOOLS)('links a source for every statement about %s', (tool) => {
    for (const line of (sections.get(tool) ?? '').split('\n')) {
      const statement = line.replace(/^- \*\*.+?:\*\* /, '');
      // "not stated" alone claims nothing about the tool.
      if (statement === 'not stated.') continue;
      expect(statement).toMatch(/\]\(https:\/\//);
    }
  });

  it('names the month of the check', () => {
    expect(read('docs/guide/compare.md')).toMatch(
      /checked in (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/,
    );
  });

  it('says when another tool fits better, and what Cartouche does not do', () => {
    const better = [
      ...(sections.get('When another tool fits better') ?? '').matchAll(/^- (.+)$/gm),
    ];
    expect(better.map(([, line]) => /^\*\*(.+?)\*\*/.exec(line!)?.[1])).toEqual([
      'Mermaid',
      'LikeC4',
      'draw.io',
    ]);
    expect(sections.get('What Cartouche does not do')).toMatch(/^- /);
  });

  it('names no number of stars or installs', () => {
    expect(read('docs/guide/compare.md')).not.toMatch(/\d[\d.,]*[kKM+]*\s+(stars|installs)/);
  });
});

describe('the README', () => {
  const readme = read('README.md');

  it('starts with the headline and the sentence of the start page, then picture and install', () => {
    const [, headline = ''] = /^ {2}text: (.+)$/m.exec(read('docs/index.md')) ?? [];
    const [, tagline = ''] = /^ {2}tagline: (.+)$/m.exec(read('docs/index.md')) ?? [];
    const parts = [`# ${headline}`, tagline, '<picture>', '## Try it and install it'];
    const places = parts.map((part) => readme.indexOf(part));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(readme.slice(0, places[0])).not.toMatch(/^[^<\n]/m);
  });

  it('has at most 700 words', () => {
    expect(readme.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(700);
  });

  it('keeps the format example, the setup from source and the license', () => {
    expect(readme).toContain('kind: class-diagram');
    expect(readme).toMatch(/git clone [^]*pnpm install[^]*pnpm start/);
    expect(readme).toContain('](LICENSE-MIT)');
  });
});
