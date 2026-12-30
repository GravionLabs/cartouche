// The page of the lint rules is linked from the guide, the command line page and the format documents, which the site builds.
// Its rows are checked against the validators by the tests of each package (`src/lint-rules.spec.ts`).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const read = (path: string) => readFileSync(`${repo}/${path}`, 'utf8');

describe('the lint rules page', () => {
  it('is linked from the guide, the command line page and the format documents', () => {
    const links = [
      'docs/guide/README.md',
      'docs/guide/command-line.md',
      'docs/specs/class-diagram-format.md',
      'docs/specs/sequence-diagram-format.md',
      'docs/specs/state-diagram-format.md',
      'docs/specs/activity-diagram-format.md',
      'docs/specs/component-diagram-format.md',
      'docs/specs/use-case-diagram-format.md',
      'docs/specs/deployment-diagram-format.md',
      'docs/specs/er-diagram-format.md',
      'docs/specs/c4-diagram-format.md',
      'docs/specs/data-flow-diagram-format.md',
      'docs/specs/mindmap-format.md',
      'docs/specs/flowchart-format.md',
    ];
    expect(links.filter((path) => !read(path).includes('lint-rules.md'))).toEqual([]);
  });
});
