// The files of testdata/import/, which are there to try the import by hand: each can be read.

import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { call } from './command-run';

const FOLDER = fileURLToPath(new URL('../../../testdata/import/', import.meta.url));

/** By what the name of a file starts with, the kind of diagram it becomes. */
const KINDS = {
  class: 'class-diagram',
  'docker-compose': 'deployment-diagram',
  er: 'er-diagram',
  flowchart: 'flowchart',
  mindmap: 'mindmap',
  sequence: 'sequence-diagram',
  state: 'state-diagram',
};

describe('the files to try the import with', () => {
  const files = readdirSync(FOLDER).filter((name) => name !== 'README.md');

  it.each(files)('%s becomes a diagram of the kind in its name', async (name) => {
    const kind = Object.entries(KINDS).find(([start]) => name.startsWith(start))?.[1];

    const { status, stdout } = await call(['convert', name, '--to', 'yaml'], { cwd: FOLDER });

    expect(status).toBe(0);
    expect(stdout.split('\n')[0]).toBe(`kind: ${kind}`);
  });
});
