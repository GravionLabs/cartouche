// The reader of Mermaid text: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { renderMindMapMermaid } from './mermaid';
import { readMindMapMermaid } from './mermaid-read';
import { largeMindMap } from './testing/large';

/** How many times the small mind map the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

describe('reading Mermaid', () => {
  const time = (nodes: number): number => {
    const text = renderMindMapMermaid(largeMindMap(nodes));
    return measure(() => readMindMapMermaid(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(500);
    const large = time(500 * FACTOR);
    expectWithinBudget(`mindmap, ${500 * FACTOR} nodes: read Mermaid`, large, 90);
    expect(large / small).toBeLessThan(MOST);
  });
});
