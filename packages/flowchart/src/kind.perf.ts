// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { flowchartKind } from './kind';
import { largeFlowchart } from './testing/large';

benchmark(flowchartKind, '200 nodes', largeFlowchart(200), {
  parse: 60,
  serialize: 50,
  validate: 50,
  layout: 90,
  svg: 80,
});
