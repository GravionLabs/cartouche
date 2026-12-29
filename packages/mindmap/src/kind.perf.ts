// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { mindMapKind } from './kind';
import { largeMindMap } from './testing/large';

benchmark(mindMapKind, '500 nodes', largeMindMap(500), {
  parse: 60,
  serialize: 50,
  layout: 50,
  svg: 50,
  plantuml: 50,
});
