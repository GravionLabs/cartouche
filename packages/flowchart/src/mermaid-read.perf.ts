// The reader of Mermaid text: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { renderFlowchartMermaid } from './mermaid';
import { readFlowchartMermaid } from './mermaid-read';
import { largeFlowchart } from './testing/large';

/** How many times the small text the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

/** Reads the text, also one that is refused at its end. */
function reading(text: string): number {
  return measure(() => {
    try {
      return readFlowchartMermaid(text);
    } catch (error) {
      // Only the time counts here.
      return error;
    }
  });
}

describe('reading Mermaid', () => {
  it('grows linearly with the text and is within its budget', () => {
    const time = (nodes: number) => reading(renderFlowchartMermaid(largeFlowchart(nodes)));
    const small = time(200);
    const large = time(200 * FACTOR);
    expectWithinBudget(`flowchart, ${200 * FACTOR} nodes: read Mermaid`, large, 120);
    expect(large / small).toBeLessThan(MOST);
  });

  it.each([
    ['blank lines', ' \n'],
    ['open tags', '<a '],
    ['open brackets', 'a['],
    ['dots', 'a -. ..'],
    ['strokes', '-'],
    ['names of lines', 'a@'],
    ['nodes without white space', 'a;'],
    ['a chain without white space', '-->a'],
    ['lines without white space', '-->a;a'],
    ['quotes', 'a["x"]\n'],
    ['subgraphs', 'subgraph s\nend\n'],
    ['data', 'a@{ w: 1 }\n'],
  ])('grows linearly with %s', (_, part) => {
    const time = (count: number) => reading(`flowchart TD\na${part.repeat(count)}`);
    const small = time(2_000);
    const large = time(2_000 * FACTOR);
    // A few milliseconds more, so that the noise of a short measurement does not count.
    expect(large).toBeLessThan(MOST * small + 20);
  });
});
