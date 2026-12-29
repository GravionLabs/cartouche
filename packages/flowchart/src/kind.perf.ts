// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one. The kind has
// no layout or drawing, so `benchmark` of the drawing package, which measures them, cannot be used.

import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { flowchartKind } from './kind';
import { largeFlowchart } from './testing/large';

const model = largeFlowchart(200);

describe('Flowchart, 200 nodes', () => {
  it.each(flowchartKind.exporters)('$id is within its budget', (exporter) => {
    const run = () => exporter.export(model, { baseName: 'large' });
    expect(() =>
      expectWithinBudget(`flowchart, 200 nodes: ${exporter.id}`, measure(run), 50),
    ).not.toThrow();
  });
});
