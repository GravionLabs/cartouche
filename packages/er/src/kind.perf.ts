// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { erDiagramKind } from './kind';
import { largeErDiagram } from './testing/large';

benchmark(erDiagramKind, '200 entities', largeErDiagram(200), {
  parse: 280,
  serialize: 90,
  validate: 50,
  layout: 50,
  svg: 60,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
