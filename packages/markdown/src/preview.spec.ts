import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createKindRegistry, type DiagramKind } from '@gravionlabs/cartouche-format';
import MarkdownIt from 'markdown-it';
import { describe, expect, it, vi } from 'vitest';
import { markdownIt, type PageFiles } from './preview';

/** A kind of the tests, whose drawing holds the whole text of its file. */
const memo: DiagramKind<string> = {
  id: 'memo',
  label: 'memo',
  filePatterns: ['*.memo.yaml'],
  create: (name) => name,
  parse: (text) => ({ model: text, notes: [] }),
  serialize: (model) => model,
  validate: () => [],
  layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
  pathOf: () => undefined,
  elementAt: () => undefined,
  svg: (model) => `<svg>${model}</svg>`,
  exporters: [],
};

const render = (text: string, files: PageFiles) =>
  markdownIt(new MarkdownIt(), {
    registry: createKindRegistry([memo]),
    files,
    page: () => '/docs/page.md',
    place: 'the docs',
  }).render(text);

const pictures = (html: string) =>
  [...html.matchAll(/src="data:image\/svg\+xml;base64,([^"]*)"/g)].map(([, data]) => data);

describe('a link, with a reader in memory', () => {
  it('is drawn from the text that the reader gives for the link and the page', () => {
    const files = vi.fn<PageFiles>(() => 'kind: memo\n');

    const html = render('![m](a%20b.memo.yaml?x#y)', files);

    expect(files.mock.calls).toEqual([['a b.memo.yaml', '/docs/page.md']]);
    // `<svg>kind: memo\n</svg>`, light and dark.
    expect(pictures(html)).toEqual([
      'PHN2Zz5raW5kOiBtZW1vCjwvc3ZnPg==',
      'PHN2Zz5raW5kOiBtZW1vCjwvc3ZnPg==',
    ]);
  });

  it('gives its message when the reader has no text', () => {
    const html = render('![m](a.memo.yaml)', () => undefined);

    expect(html).toContain('Diagram: a.memo.yaml cannot be read from the docs.');
    expect(html).not.toContain('<img');
  });

  it.each([
    ['outside ASCII', 'é ü € 漢字 😀'],
    ['with half a character', 'a\ud800b\udc00'],
    ['that is long', '€😀'.repeat(50_000)],
  ])('is written into the data: URI as Buffer writes it, for text %s', (_, text) => {
    const diagram = `kind: memo\nname: ${text}\n`;

    const [light] = pictures(render('![m](a.memo.yaml)', () => diagram));

    expect(light).toBe(Buffer.from(`<svg>${diagram}</svg>`, 'utf8').toString('base64'));
  });
});

describe('the entry', () => {
  it('reaches no module that imports from node:', () => {
    const specifiers = new Set<string>();
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const code = readFileSync(file, 'utf8');
      // Type imports are gone in what runs.
      for (const [, name] of code.matchAll(
        /^(?:import|export)\s(?!type\s)[^;]*?from\s'([^']+)';/gm,
      )) {
        specifiers.add(name!);
        if (name!.startsWith('.')) walk(join(dirname(file), `${name}.ts`));
      }
    };

    walk(join(import.meta.dirname, 'preview.ts'));

    expect([...seen].map((file) => file.slice(import.meta.dirname.length + 1))).toContain(
      'diagram.ts',
    );
    expect([...specifiers].filter((name) => name.startsWith('node:'))).toEqual([]);
  });
});
