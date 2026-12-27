// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeComponentDiagram } from '../testing/large';
import { componentDiagramKind } from './kind';

benchmark(componentDiagramKind, '200 elements', largeComponentDiagram(200), {
  parse: 100,
  serialize: 60,
  validate: 50,
  layout: 150,
  svg: 300,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
