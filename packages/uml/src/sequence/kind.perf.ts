// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeSequenceDiagram } from '../testing/large';
import { sequenceDiagramKind } from './kind';

benchmark(sequenceDiagramKind, '50 messages', largeSequenceDiagram(50), {
  parse: 50,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 50,
});
benchmark(sequenceDiagramKind, '200 messages', largeSequenceDiagram(200), {
  parse: 110,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 50,
});
benchmark(sequenceDiagramKind, '500 messages', largeSequenceDiagram(500), {
  parse: 180,
  serialize: 100,
  validate: 50,
  layout: 50,
  svg: 50,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
