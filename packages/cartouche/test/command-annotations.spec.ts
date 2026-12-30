// `lint` and `export --to svg` with notes and frames, for every kind that has them.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/index';
import { call } from './command-run';

/** For each kind a diagram with one element, and the id of that element. */
const EXAMPLES: Readonly<Record<string, readonly [string, string]>> = {
  'class-diagram': ['classes:\n  - id: order\n    name: Order\n', 'order'],
  'state-diagram': ['states:\n  - id: open\n    name: Open\n', 'open'],
  'activity-diagram': ['nodes:\n  - id: order\n    name: Take order\n', 'order'],
  'er-diagram': ['entities:\n  - id: order\n    name: Order\n', 'order'],
};

const kinds = kindRegistry.all().filter((kind) => kind.annotations);

let project: string;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-'));
  for (const { id } of kinds) {
    const [elements, target] = EXAMPLES[id] ?? ['', ''];
    writeFileSync(
      join(project, `${id}.yaml`),
      `kind: ${id}
version: 1
name: Shop
${elements}annotations:
  - id: why
    type: note
    text: Kept for ten years.
    to: ${target}
  - id: phase
    type: frame
    name: Phase 1
    around: [${target}, gone]
`,
    );
  }
});

afterAll(() => rmSync(project, { recursive: true, force: true }));

describe('notes and frames on the command line', () => {
  it('have an example of each kind that has them', () => {
    expect(kinds.map(({ id }) => id).sort()).toEqual(Object.keys(EXAMPLES).sort());
  });

  it.each(kinds.map(({ id }) => id))('%s: lint reports an unknown element', async (id) => {
    const { status, stdout } = await call(['lint', `${id}.yaml`], { cwd: project });

    expect(status).toBe(1);
    expect(stdout).toContain('unknown-frame-element');
  });

  it.each(kinds.map(({ id }) => id))('%s: the SVG shows the note and the frame', async (id) => {
    const { status, stdout } = await call(['export', `${id}.yaml`, '--to', 'svg'], {
      cwd: project,
    });

    expect(status).toBe(0);
    expect(stdout).toContain('>Kept for ten years.</text>');
    expect(stdout).toContain('>Phase 1</text>');
  });
});
