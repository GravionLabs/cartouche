// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeUseCaseDiagram } from '../testing/large';
import { useCaseDiagramKind } from './kind';

benchmark(useCaseDiagramKind, '200 elements', largeUseCaseDiagram(200), {
  parse: 120,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 90,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
