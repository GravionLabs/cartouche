// The page of the lint rules is linked from the command line page, the format documents and the skill. Its rows are checked
// against the tables of the validators by the tests of each package (`src/lint-rules.spec.ts`).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

describe('the lint rules page', () => {
  it('is linked from the command line page, the format documents, the guide and the skill', () => {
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
      'docs/specs/mindmap-format.md',
      'docs/specs/flowchart-format.md',
      'skills/cartouche/SKILL.md',
    ];
    expect(links.filter((path) => !read(path).includes('lint-rules'))).toEqual([]);
  });
});
