// The examples of the skill for coding agents (skills/cartouche) fit the format: the built command reads each of them
// and has nothing to say. They stand in the files that the skill names for each kind (references/).

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const root = fileURLToPath(new URL('../../../skills/cartouche/', import.meta.url));
const skill = [
  'SKILL.md',
  ...readdirSync(join(root, 'references')).map((name) => `references/${name}`),
]
  .map((file) => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n'))
  .join('\n');

/** The fenced blocks of the skill, without the indent of a block inside a list. */
const blocks = [...skill.matchAll(/^([ \t]*)```(\S*)\n([\s\S]*?)^\1```$/gm)].map(
  ([, indent = '', language = '', body = '']) => ({
    language,
    text: body.replaceAll(new RegExp(`^${indent}`, 'gm'), ''),
  }),
);
const examples = blocks
  .filter(({ language }) => language === 'yaml')
  .map(({ text }) => ({ name: /^kind: (.*)$/m.exec(text)?.[1] ?? 'no kind', text }));

const folder = mkdtempSync(join(tmpdir(), 'cartouche-skill-'));
// The example of a sequence diagram refers to this file, and lint looks it up beside the example.
writeFileSync(
  join(folder, 'payment.uml.yaml'),
  'kind: sequence-diagram\nversion: 1\nname: Payment\nparticipants: []\n',
);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe('the examples of the skill', () => {
  it('are one of each format', () => {
    expect(examples.map(({ name }) => name).sort()).toEqual([
      'activity-diagram',
      'c4-diagram',
      // The second one shows notes and frames.
      'class-diagram',
      'class-diagram',
      'component-diagram',
      'data-flow-diagram',
      'deployment-diagram',
      'er-diagram',
      'flowchart',
      'mindmap',
      'sequence-diagram',
      'state-diagram',
      'use-case-diagram',
    ]);
  });

  it('are all in blocks marked yaml, so that none goes unchecked', () => {
    const others = blocks.filter(({ language }) => language !== 'yaml');

    expect(others.filter(({ text }) => /^\s*kind:/m.test(text))).toEqual([]);
  });

  // Lint, below, also says that every `lane` of a node names one of them and that none is left out.
  it('show lanes in the activity diagram', () => {
    const { text } = examples.find(({ name }) => name === 'activity-diagram')!;

    expect(text).toMatch(/^lanes:\n  - id: /m);
    expect(text).toMatch(/^    lane: /m);
  });

  it.each(examples)('$name: cartouche lint finds nothing', ({ name, text }) => {
    const ending =
      {
        'er-diagram': 'er',
        'c4-diagram': 'c4',
        mindmap: 'mindmap',
        flowchart: 'flow',
        'data-flow-diagram': 'dfd',
      }[name] ?? 'uml';
    const file = `example.${ending}.yaml`;
    writeFileSync(join(folder, file), text);

    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, 'lint', file], {
      cwd: folder,
      encoding: 'utf8',
    });

    expect({ status, stdout, stderr }).toEqual({ status: 0, stdout: '', stderr: '' });
  });
  it('show a free note, a note to an element and two frames', () => {
    const lists = examples.map(({ text }) => text.split(/^annotations:\n/m)[1] ?? '');
    const count = (list: string, pattern: RegExp) => list.match(pattern)?.length ?? 0;

    expect(
      lists.map((list) => ({
        notes: count(list, /type: note$/gm),
        linked: count(list, /^    to: /gm),
        frames: count(list, /type: frame$/gm),
      })),
    ).toContainEqual({ notes: 2, linked: 1, frames: 2 });
  });
});
