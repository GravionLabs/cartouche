// The reader of DBML: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { readErDiagramDbml } from './dbml-read';

/** How many times the small text the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

/** Tables with a partial, an inline `ref` and a `Ref` each, to the table before. */
function schema(tables: number): string {
  const lines = ['TablePartial stamps {', '  created_at timestamp [not null]', '}'];
  for (let i = 0; i < tables; i++) {
    const before = Math.max(0, i - 1);
    lines.push(
      `Table t${i} as a${i} [headercolor: #fff] {`,
      '  id integer [pk, increment]',
      "  name varchar(200) [not null, unique, note: 'The name']",
      `  parent_id integer [ref: > t${before}.id]`,
      '  other_id integer',
      '  ~stamps',
      '  indexes { (name, other_id) [unique] }',
      "  Note: '''",
      '    A table.',
      "  '''",
      '}',
      `Ref: a${i}.other_id > t${before}.id [delete: cascade]`,
    );
  }
  return lines.join('\n');
}

describe('reading DBML', () => {
  const time = (tables: number): number => {
    const text = schema(tables);
    return measure(() => readErDiagramDbml(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(200);
    const large = time(200 * FACTOR);
    expectWithinBudget(`er-diagram, ${200 * FACTOR} tables: read DBML`, large, 200);
    expect(large / small).toBeLessThan(MOST);
  });
});
