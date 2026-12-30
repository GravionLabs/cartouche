// Notes and frames (ADR 0975) over all kinds: each kind calls the shared functions itself, so this is
// what tells of one that misses them. Then the commands with the kinds whose notes are always linked.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Annotation, openDocument } from '@gravionlabs/cartouche-format';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';
import { call } from './command-run';

/**
 * The kinds that do not have them yet, with the issue that brings them. A new kind does not go here:
 * it has `annotations`. A kind that has them by now is checked like any other.
 */
const PENDING: Readonly<Record<string, number>> = {
  'state-diagram': 978,
  'activity-diagram': 978,
  'er-diagram': 978,
  'component-diagram': 979,
  'use-case-diagram': 979,
  'deployment-diagram': 979,
  'c4-diagram': 980,
  flowchart: 980,
  'data-flow-diagram': 980,
};

const kinds = kindRegistry.all();
const folder = new URL('../../../samples/', import.meta.url);
const samples = readdirSync(folder).map((name) =>
  openDocument(readFileSync(new URL(name, folder), 'utf8'), kindRegistry),
);

describe('notes and frames', () => {
  it('are in every kind of diagram', () => {
    const without = kinds.filter((kind) => !kind.annotations).map(({ id }) => id);
    expect(without.filter((id) => !(id in PENDING))).toEqual([]);
  });

  it.each(kinds.filter((kind) => kind.annotations).map((kind) => [kind.id, kind] as const))(
    'of a %s are written, read, checked, placed and drawn',
    (id, kind) => {
      const sample = samples.find((candidate) => candidate.kind.id === id)!.model;
      const support = kind.annotations!;
      const [target] = support.targets(sample);
      const annotations: Annotation[] = [
        { id: 'the-note', type: 'note', text: 'Said here', to: target! },
        { id: 'the-frame', type: 'frame', name: 'Kept so', around: [target!, 'gone'] },
      ];
      const model = support.replace(sample, annotations);

      expect(support.list(kind.parse(kind.serialize(model)).model)).toEqual(annotations);
      expect(kind.pathOf(model, 'the-frame')).toEqual(['annotations', 1]);
      expect(kind.elementAt(model, ['annotations', 0])).toBe('the-note');
      expect(kind.validate(model).map(({ code }) => code)).toEqual(['unknown-frame-element']);
      const { annotations: places } = kind.layout(model);
      expect([...places!.notes.keys(), ...places!.frames.keys()]).toEqual([
        'the-note',
        'the-frame',
      ]);
      const svg = kind.svg(model, {});
      expect(svg).toContain('>Said here<');
      expect(svg).toContain('>Kept so<');
    },
  );
});

describe('the commands with linked notes', () => {
  let project: string;
  const cartouche = (...args: string[]) => call(args, { cwd: project });

  beforeAll(() => {
    project = mkdtempSync(join(tmpdir(), 'cartouche-annotations-'));
  });
  afterAll(() => rmSync(project, { recursive: true, force: true }));

  const SEQUENCE = `kind: sequence-diagram
version: 1
name: Pay
participants:
  - id: a
    name: Shop
    kind: control
`;
  const MIND_MAP = `kind: mindmap
version: 1
name: Launch
root:
  id: a
  text: Launch
`;
  const ANNOTATIONS = `annotations:
  - id: why
    type: note
    text: Said here
    to: a
  - id: phase
    type: frame
    name: Phase 1
    around:
      - a
`;

  describe.each([
    ['sequence diagram', 'pay.uml.yaml', SEQUENCE, 12],
    ['mind map', 'launch.mindmap.yaml', MIND_MAP, 11],
  ])('of a %s', (_what, file, head, noteLine) => {
    const lint = async (text: string) => {
      writeFileSync(join(project, file), text);
      return cartouche('lint', file);
    };

    it('lint finds nothing, and export draws both', async () => {
      expect(await lint(head + ANNOTATIONS)).toEqual({ status: 0, stdout: '', stderr: '' });

      const { status, stdout } = await cartouche('export', file, '--to', 'svg');
      expect(status).toBe(0);
      expect(stdout).toContain('>Said here<');
      expect(stdout).toContain('>Phase 1<');
    });

    it('lint reports an unknown target at its line', async () => {
      const { status, stdout } = await lint(head + ANNOTATIONS.replace('to: a', 'to: b'));
      expect(status).toBe(1);
      expect(stdout).toMatch(new RegExp(`:${noteLine}:\\d+: error unknown-note-target: `));
    });

    it('lint says what to do about a note without a target and one with a position', async () => {
      const free = await lint(head + ANNOTATIONS.replace('    to: a\n', ''));
      expect(free.status).toBe(1);
      expect(free.stdout).toContain('error format: annotations[0].to must be the id of an element');

      const placed = await lint(
        head + ANNOTATIONS.replace('to: a\n', 'to: a\n    position: { x: 1, y: 2 }\n'),
      );
      expect(placed.status).toBe(1);
      expect(placed.stdout).toContain('error format: annotations[0].position must be left out');
    });
  });
});
