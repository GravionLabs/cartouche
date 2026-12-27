// The reader of Mermaid text: its time grows linearly with the text.
// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { renderErDiagramMermaid } from './mermaid';
import { readErDiagramMermaid } from './mermaid-read';
import { largeErDiagram } from './testing/large';

/** How many times the small diagram the large one is. */
const FACTOR = 8;

/** Linear time gives `FACTOR`, quadratic time its square; the rest is room for a busy machine. */
const MOST = 3 * FACTOR;

describe('reading Mermaid', () => {
  const time = (entities: number): number => {
    const text = renderErDiagramMermaid(largeErDiagram(entities));
    return measure(() => readErDiagramMermaid(text));
  };

  it('grows linearly with the text and is within its budget', () => {
    const small = time(200);
    const large = time(200 * FACTOR);
    expectWithinBudget(`er-diagram, ${200 * FACTOR} entities: read Mermaid`, large, 90);
    expect(large / small).toBeLessThan(MOST);
  });
});
