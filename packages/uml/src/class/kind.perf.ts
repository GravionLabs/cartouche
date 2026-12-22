// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '../testing/benchmark';
import { largeClassDiagram } from '../testing/large';
import { classDiagramKind } from './kind';

benchmark(classDiagramKind, '50 classes', largeClassDiagram(50), {
  parse: 280,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 120,
});
benchmark(classDiagramKind, '200 classes', largeClassDiagram(200), {
  parse: 630,
  serialize: 130,
  validate: 50,
  layout: 460,
  svg: 630,
});
benchmark(classDiagramKind, '500 classes', largeClassDiagram(500), {
  parse: 1410,
  serialize: 420,
  validate: 50,
  layout: 3600,
  svg: 4780,
  mermaid: 50,
  markdown: 50,
});
