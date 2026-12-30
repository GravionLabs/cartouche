import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKindRegistry, type DiagramKind, readYaml } from '@gravionlabs/cartouche-format';
import MarkdownIt from 'markdown-it';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fenceLanguages, filesInside, markdownIt } from './index';

interface Note {
  readonly name: string;
}

/** A small kind of the tests: its drawing says its name and the theme. */
function noteKind(id: string, filePatterns: readonly string[]): DiagramKind<Note> {
  return {
    id,
    label: id,
    filePatterns,
    create: (name) => ({ name }),
    parse: (text) => {
      const { name } = readYaml(text) as Note;
      if (name === 'broken') throw new Error('secret of the drawing');
      return { model: { name }, notes: [] };
    },
    serialize: ({ name }) => `kind: ${id}\nname: ${name}\n`,
    validate: () => [],
    layout: () => ({ bounds: { x: 0, y: 0, width: 0, height: 0 }, elements: new Map() }),
    pathOf: () => undefined,
    elementAt: () => undefined,
    svg: ({ name }, { theme }) =>
      `<svg><title id="t">${name}</title><desc id="d">A ${id}.</desc>${theme}</svg>`,
    exporters: [],
  };
}

const registry = createKindRegistry([
  noteKind('note', ['*.memo.yaml', '*.memo.json']),
  noteKind('list', ['*.memo.yaml']),
  noteKind('plan', ['*.plan.yaml']),
  noteKind('any', ['*.yaml', '*.any']),
]);

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'cartouche-markdown-'));
  mkdirSync(join(folder, 'docs'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const render = (text: string) =>
  markdownIt(new MarkdownIt(), {
    registry,
    files: filesInside(() => [folder]),
    page: (env) => (env as { file: string }).file,
    place: 'the docs',
  }).render(text, { file: join(folder, 'docs', 'page.md') });

const image = (theme: string, svg: string, alt: string) =>
  `<img class="cartouche-diagram-${theme}" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" alt="${alt}">`;
const pictures = (id: string, name: string) => {
  const svg = (theme: string) =>
    `<svg><title id="t">${name}</title><desc id="d">A ${id}.</desc>${theme}</svg>`;
  const alt = `${name}. A ${id}.`;
  return `<span class="cartouche-diagram">${image('light', svg('light'), alt)}${image('dark', svg('dark'), alt)}</span>`;
};

describe('fenceLanguages', () => {
  it('are the names of the YAML files of the kinds, each once', () => {
    expect(fenceLanguages(registry)).toEqual(['memo', 'plan']);
  });

  it('are none without a kind', () => {
    expect(fenceLanguages(createKindRegistry([]))).toEqual([]);
  });
});

describe('a fence', () => {
  it('is drawn as a light and a dark picture, by the kind that its text names', () => {
    expect(render('```memo\nkind: list\nname: Shop\n```\n')).toBe(
      `<div>${pictures('list', 'Shop')}</div>\n`,
    );
  });

  it.each(['note', 'yaml', 'memo.yaml', ''])('of the language "%s" is left alone', (language) => {
    const text = '```' + language + '\nkind: note\nname: Shop\n```\n';

    expect(render(text)).toBe(new MarkdownIt().render(text));
  });

  it('that cannot be read is a message with its line', () => {
    expect(render('```memo\nname: Shop\nkind: <b>\n```\n')).toMatch(
      /^<div><span class="cartouche-diagram cartouche-diagram-error">Diagram, line 2: Unknown kind &quot;&lt;b&gt;&quot;[^<]*<\/span><\/div>\n$/,
    );
  });

  it('that fails otherwise is a message without the reason', () => {
    expect(render('```memo\nkind: note\nname: broken\n```\n')).toBe(
      '<div><span class="cartouche-diagram cartouche-diagram-error">Diagram: it could not be drawn.</span></div>\n',
    );
  });
});

describe('an image link', () => {
  it.each(['a.plan.yaml', '/docs/a.plan.yaml', 'A.PLAN.yaml'])('to %s is drawn', (link) => {
    const file = link.split('/').at(-1)!;
    writeFileSync(join(folder, 'docs', file), 'kind: plan\nname: Trip\n');

    expect(render(`![plan](${link})`)).toBe(`<p>${pictures('plan', 'Trip')}</p>\n`);
  });

  it.each(['a.png', 'a.yaml', 'a.memo.json', 'https://example.com/a.plan.yaml'])(
    'to %s is left alone',
    (link) => {
      expect(render(`![a](${link})`)).toBe(`<p><img src="${link}" alt="a"></p>\n`);
    },
  );

  it('to a file that cannot be read names the place that the caller gives', () => {
    expect(render('![plan](gone.plan.yaml)')).toBe(
      '<p><span class="cartouche-diagram cartouche-diagram-error">Diagram: gone.plan.yaml cannot be read from the docs.</span></p>\n',
    );
  });
});
