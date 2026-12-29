// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { expectWithinBudget, measure } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { flowchartKind } from './kind';
import { largeFlowchart } from './testing/large';

const model = largeFlowchart(200);

benchmark(flowchartKind, '200 nodes', model, {
  parse: 60,
  serialize: 50,
  validate: 50,
  layout: 90,
  svg: 80,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});

// `benchmark` does not measure the JSON exporter.
describe('Flowchart, 200 nodes', () => {
  it('json is within its budget', () => {
    const exporter = flowchartKind.exporters.find(({ id }) => id === 'json')!;
    const run = () => exporter.export(model, { baseName: 'large' });
    expect(() => expectWithinBudget('flowchart, 200 nodes: json', measure(run), 50)).not.toThrow();
  });
});
