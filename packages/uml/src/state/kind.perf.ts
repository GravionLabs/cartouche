// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeStateDiagram } from '../testing/large';
import { stateDiagramKind } from './kind';

benchmark(stateDiagramKind, '200 states', largeStateDiagram(200), {
  parse: 120,
  serialize: 90,
  validate: 50,
  layout: 160,
  svg: 260,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
