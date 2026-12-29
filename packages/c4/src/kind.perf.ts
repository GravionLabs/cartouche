// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { c4DiagramKind } from './kind';
import { largeC4Diagram } from './testing/large';

benchmark(c4DiagramKind, '200 elements', largeC4Diagram(200), {
  parse: 110,
  serialize: 50,
  layout: 150,
  svg: 150,
  plantuml: 50,
});
