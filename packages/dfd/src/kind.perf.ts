// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { dataFlowDiagramKind } from './kind';
import { largeDataFlowDiagram } from './testing/large';

benchmark(
  // The kind has no exporters yet.
  { ...dataFlowDiagramKind, exporters: [] },
  '200 elements',
  largeDataFlowDiagram(200),
  { parse: 70, serialize: 50, layout: 300, svg: 270 },
);
