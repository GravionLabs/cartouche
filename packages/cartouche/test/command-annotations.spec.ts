// `lint` and `export --to svg` for every kind that has notes and frames, without a process.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';
import { call } from './command-run';

interface Example {
  /** A file with two elements, `a` and `b`. */
  readonly text: string;
  readonly ending: string;
}

const uml = (kind: string, list: string, entry: string): Example => ({
  ending: 'uml',
  text: `kind: ${kind}
version: 1
name: Shop
${list}:
  - id: a
    name: A${entry}
  - id: b
    name: B${entry}
`,
});

/** One for each kind that has notes and frames. */
const EXAMPLES: Readonly<Record<string, Example>> = {
  'class-diagram': uml('class-diagram', 'classes', ''),
  'component-diagram': uml('component-diagram', 'elements', ''),
  'use-case-diagram': uml('use-case-diagram', 'elements', ''),
  'deployment-diagram': uml('deployment-diagram', 'elements', ''),
};

const annotated = kindRegistry
  .all()
  .filter((kind) => kind.annotations)
  .map(({ id }) => id);

let project: string;
beforeAll(() => (project = mkdtempSync(join(tmpdir(), 'cartouche-annotations-'))));
afterAll(() => rmSync(project, { recursive: true, force: true }));

it('has an example of every kind with notes and frames', () => {
  expect([...annotated].sort()).toEqual(Object.keys(EXAMPLES).sort());
});

describe.each(annotated)('the command on a %s with notes and frames', (id) => {
  const { text, ending } = EXAMPLES[id]!;
  const file = `${id}.${ending}.yaml`;

  it('shows a note to an unknown element', async () => {
    writeFileSync(
      join(project, file),
      `${text}annotations:\n  - id: n\n    type: note\n    text: N\n    to: gone\n`,
    );
    const { status, stdout } = await call(['lint', file], { cwd: project });

    expect(status).toBe(1);
    expect(stdout).toContain('error unknown-note-target');
  });

  it('draws the note and the frame', async () => {
    writeFileSync(
      join(project, file),
      `${text}annotations:\n  - id: n\n    type: note\n    text: Because\n    to: a\n` +
        `  - id: f\n    type: frame\n    name: Phase\n    around: [a, b]\n`,
    );
    const { status, stdout } = await call(['export', file, '--to', 'svg'], {
      cwd: project,
    });

    expect(status).toBe(0);
    expect(stdout).toContain('>Because</text>');
    expect(stdout).toContain('>Phase</text>');
  });
});
