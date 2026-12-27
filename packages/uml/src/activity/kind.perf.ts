// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeActivityDiagram } from '../testing/large';
import { activityDiagramKind } from './kind';

benchmark(activityDiagramKind, '200 nodes', largeActivityDiagram(200), {
  parse: 70,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 50,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});

benchmark(activityDiagramKind, '200 nodes in 5 lanes', largeActivityDiagram(200, 5), {
  parse: 90,
  serialize: 50,
  validate: 50,
  layout: 50,
  svg: 110,
  mermaid: 50,
  plantuml: 50,
  markdown: 50,
});
