// The notes and frames of every kind that has them, with the commands, without a process.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';
import { call } from './command-run';

/** A diagram of each kind with the elements `a` and `b` and the line `l` between them. */
const DIAGRAMS: Readonly<Record<string, string>> = {
  'class-diagram':
    'classes:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'relations:\n  - id: l\n    kind: association\n    from: a\n    to: b\n',
  'c4-diagram':
    'elements:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'relations:\n  - id: l\n    from: a\n    to: b\n    text: calls\n',
  flowchart:
    'nodes:\n  - id: a\n    text: A\n  - id: b\n    text: B\n' +
    'lines:\n  - id: l\n    from: a\n    to: b\n',
  'data-flow-diagram':
    'elements:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'flows:\n  - id: l\n    from: a\n    to: b\n    text: data\n',
  'sequence-diagram':
    'participants:\n  - id: a\n    name: A\n    kind: actor\n  - id: b\n    name: B\n    kind: control\n' +
    'messages:\n  - id: l\n    from: a\n    to: b\n    kind: sync\n',
  // It has no lines with an id: a second branch stands for one.
  mindmap:
    'root:\n  id: a\n  text: A\n  children:\n' +
    '    - id: b\n      text: B\n    - id: l\n      text: L\n',
  'state-diagram':
    'states:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'transitions:\n  - id: l\n    from: a\n    to: b\n',
  'activity-diagram':
    'nodes:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'flows:\n  - id: l\n    from: a\n    to: b\n',
  'er-diagram':
    'entities:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
    'relationships:\n  - id: l\n    from: a\n    to: b\n' +
    '    cardinality:\n      from: one\n      to: zero-or-many\n',
};
// Those of the other kinds with elements: the lists are the same.
const elements = (kind: string) =>
  'elements:\n  - id: a\n    name: A\n  - id: b\n    name: B\n' +
  `relations:\n  - id: l\n    kind: ${kind}\n    from: a\n    to: b\n`;
const UML: Readonly<Record<string, string>> = {
  'component-diagram': elements('depends-on'),
  'use-case-diagram': elements('include'),
  'deployment-diagram': elements('communication-path'),
};
const ANNOTATIONS =
  'annotations:\n' +
  '  - id: on-element\n    type: note\n    text: About A\n    to: a\n' +
  '  - id: on-line\n    type: note\n    text: About the line\n    to: l\n' +
  '  - id: both\n    type: frame\n    name: Phase 1\n    around:\n      - a\n      - b\n';

const annotated = kindRegistry.all().filter((kind) => kind.annotations);
const linkedOnly = annotated.filter((kind) => kind.annotations!.linkedNotesOnly);

let project: string;
const cartouche = (...args: string[]) => call(args, { cwd: project });
const save = (name: string, content: string) => writeFileSync(join(project, name), content);

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-annotations-'));
});

afterAll(() => rmSync(project, { recursive: true, force: true }));

describe('cartouche and annotations', () => {
  // A new kind has them too: it calls the shared functions (ADR 0975).
  it('are in every kind of diagram', () => {
    const without = kindRegistry.all().filter((kind) => !kind.annotations);
    expect(without.map(({ id }) => id)).toEqual([]);
  });

  it('covers each kind that has them', () => {
    expect(annotated.map(({ id }) => id).sort()).toEqual(
      Object.keys({ ...DIAGRAMS, ...UML }).sort(),
    );
  });

  /** How the Markdown page of each kind names the line `l`. */
  const LINE_NAMES: Readonly<Record<string, string>> = {
    'class-diagram': 'A → B',
    'sequence-diagram': 'message 1',
    'state-diagram': 'A → B',
    'activity-diagram': 'A → B',
    'component-diagram': 'A → B',
    'use-case-diagram': 'A → B',
    'deployment-diagram': 'A → B',
    'er-diagram': 'Exactly one A relates to zero or more B',
    'c4-diagram': 'calls',
    mindmap: 'L',
    flowchart: 'A → B',
    'data-flow-diagram': 'data',
  };

  it.each(kindRegistry.all().map((kind) => [kind.id, kind] as const))(
    'are a section of the Markdown page of a %s',
    async (id, kind) => {
      const file = `page-${id}${kind.filePatterns[0]!.slice(1)}`;
      const page = async (annotations: string) => {
        save(file, `kind: ${id}\nversion: 1\nname: A\n${DIAGRAMS[id] ?? UML[id]}${annotations}`);
        const out = `${id}.md`;
        const { status, stderr } = await cartouche(
          'export',
          file,
          '--to',
          'md',
          '--out',
          out,
          '--force',
        );
        expect([status, stderr]).toEqual([0, '']);
        return readFileSync(join(project, out), 'utf8');
      };

      expect(await page('')).not.toContain('## Notes and frames');
      expect(await page(ANNOTATIONS)).toContain(
        '\n\n## Notes and frames\n\n' +
          '| Note | Leads to |\n| :-- | :-- |\n' +
          `| About A | A |\n| About the line | ${LINE_NAMES[id]} |\n\n` +
          '| Frame | Elements |\n| :-- | :-- |\n| Phase 1 | A, B |\n',
      );
    },
  );

  describe.each(annotated.map((kind) => [kind.id, kind] as const))('of a %s', (id, kind) => {
    const pattern = kind.filePatterns[0]!.slice(1);
    const file = `${id}${pattern}`;
    const text = () => `kind: ${id}\nversion: 1\nname: A\n${DIAGRAMS[id] ?? UML[id]}${ANNOTATIONS}`;

    it('reads and writes them back the same, as YAML and JSON', async () => {
      const { model } = kind.parse(text());
      const json = kind.exporters.find((exporter) => exporter.id === 'json')!;
      const [copy] = await json.export(model, { baseName: id });

      expect(kind.serialize(model)).toBe(text());
      expect(kind.parse(copy!.content as string).model).toStrictEqual(model);
    });

    it('knows their targets and places', () => {
      const { model } = kind.parse(text());

      expect(kind.annotations!.targets(model)).toEqual(['a', 'b', 'l']);
      expect(kind.pathOf(model, 'both')).toEqual(['annotations', 2]);
      expect(kind.elementAt(model, ['annotations', 2])).toBe('both');
      expect(kind.annotations!.replace(model, [])).not.toHaveProperty('annotations');
      expect([...kind.layout(model).elements.keys()]).toEqual(
        expect.arrayContaining(['on-element', 'on-line', 'both']),
      );
    });

    it('lints them', async () => {
      const broken = text()
        .replace('to: a\n  - id: on-line', 'to: gone\n  - id: on-line')
        .replace('      - b\n', '      - b\n      - gone\n');
      save(file, broken);

      const { status, stdout } = await cartouche('lint', file);

      expect(status).toBe(1);
      expect(stdout).toContain(' error unknown-note-target: ');
      expect(stdout).toContain(' unknown-frame-element: ');
    });

    it('draws them', async () => {
      save(file, text());

      const { status, stdout: svg } = await cartouche('export', file, '--to', 'svg');

      expect(status).toBe(0);
      for (const shown of ['About A', 'About the line', 'Phase 1']) {
        expect(svg).toContain(`>${shown}<`);
      }
    });
  });

  // A new kind without a diagram above or without the comparison of its notes fails here.
  describe.each(kindRegistry.all().map(({ id }) => id))('of two %ss compared', (id) => {
    const ending = kindRegistry.get(id)!.filePatterns[0]!.slice(1);
    const [old, now] = [`old${ending}`, `now${ending}`];
    const compare = (...options: string[]) => {
      const text = `kind: ${id}\nversion: 1\nname: A\n${DIAGRAMS[id] ?? UML[id]}${ANNOTATIONS}`;
      save(old, text);
      save(
        now,
        text
          .replace(/ {2}- id: on-element\n(?: {4}.*\n)+/, '')
          .replace('About the line', 'More about it')
          .replace('id: both', 'id: phase'),
      );
      return cartouche('diff', old, now, ...options);
    };

    it('says what changed', async () => {
      const { status, stdout } = await compare();

      expect(status).toBe(1);
      expect(stdout.trim().split('\n')).toEqual([
        'removed note "About A"',
        'removed frame "Phase 1"',
        'added frame "Phase 1"',
        'changed note "More about it": text "About the line" → "More about it"',
      ]);
    });

    it('marks it in the picture, with what was removed', async () => {
      const { status, stdout: svg } = await compare('--to', 'svg');

      expect(status).toBe(1);
      const marks = [...svg.matchAll(/class="mark-(\w+)"/g)].map(([, mark]) => mark);
      expect(marks.sort()).toEqual(['added', 'changed', 'removed', 'removed']);
      expect(svg).toContain('>About A<');
      expect(svg).toContain('1 note and 1 frame.');
    });

    it('finds no difference between the same notes and frames', async () => {
      await compare();
      const words = await cartouche('diff', old, old);
      const picture = await cartouche('diff', old, old, '--to', 'svg');
      const exported = await cartouche('export', old, '--to', 'svg');

      expect([words.status, words.stdout]).toEqual([0, '']);
      expect(picture.stdout).toBe(exported.stdout);
    });
  });

  it('know the kinds that place every note by themselves', () => {
    expect(linkedOnly.map(({ id }) => id).sort()).toEqual(['mindmap', 'sequence-diagram']);
  });

  it.each(linkedOnly.map((kind) => [kind.id, kind.filePatterns[0]!.slice(1)] as const))(
    'of a %s: lint says what to do about a note without a target and one with a position',
    async (id, ending) => {
      const text = `kind: ${id}\nversion: 1\nname: A\n${DIAGRAMS[id]}${ANNOTATIONS}`;
      const file = `linked-${id}${ending}`;

      save(file, text.replace('    text: About A\n    to: a\n', '    text: About A\n'));
      const free = await cartouche('lint', file);
      expect(free.status).toBe(1);
      expect(free.stdout).toContain('error format: annotations[0].to must be the id of an element');

      save(file, text.replace('to: l\n', 'to: l\n    position: { x: 1, y: 2 }\n'));
      const placed = await cartouche('lint', file);
      expect(placed.status).toBe(1);
      expect(placed.stdout).toContain('error format: annotations[1].position must be left out');
    },
  );
});
