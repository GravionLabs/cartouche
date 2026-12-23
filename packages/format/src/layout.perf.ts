// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { describe, expect, it } from 'vitest';
import { layoutGraph } from './layout';
import { expectWithinBudget, measure } from './testing/perf';
import { nestedGraph } from './testing/nested';

describe('layoutGraph, nodes inside nodes', () => {
  it('is within its budget for 200 nodes at 3 levels', () => {
    const graph = nestedGraph();
    const run = () => layoutGraph(graph);
    expect(() =>
      expectWithinBudget('layout, 200 nodes at 3 levels', measure(run), 50),
    ).not.toThrow();
  });
});
