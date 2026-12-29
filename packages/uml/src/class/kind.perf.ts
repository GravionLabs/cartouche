// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeClassDiagram, largeNestedClassDiagram } from '../testing/large';
import { classDiagramKind } from './kind';

benchmark(classDiagramKind, '50 classes', largeClassDiagram(50), {
  parse: 200,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 50,
});
benchmark(classDiagramKind, '200 classes', largeClassDiagram(200), {
  parse: 510,
  serialize: 130,
  validate: 50,
  layout: 50,
  svg: 90,
});
benchmark(classDiagramKind, '500 classes', largeClassDiagram(500), {
  parse: 550,
  serialize: 420,
  validate: 50,
  layout: 310,
  svg: 480,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
benchmark(classDiagramKind, '500 classes in nested packages', largeNestedClassDiagram(500), {
  parse: 660,
  serialize: 360,
  layout: 140,
  svg: 330,
});
