// Budgets in milliseconds: docs/specs/performance-budgets.md, which says how to set one.

import { benchmark } from '@gravionlabs/cartouche-drawing/testing/benchmark';
import { largeDeploymentDiagram } from '../testing/large';
import { deploymentDiagramKind } from './kind';

benchmark(deploymentDiagramKind, '200 elements', largeDeploymentDiagram(200), {
  parse: 70,
  serialize: 50,
  layout: 70,
  svg: 130,
  plantuml: 50,
});
