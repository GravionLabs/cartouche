// A module of its own: a bundle that only takes `deploymentDiagramViewKind` then leaves the reader out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import { deploymentDiagramComposeImporter } from './compose-read';
import type { DeploymentDiagramLayout } from './layout';
import type { DeploymentDiagram } from './model';
import { deploymentDiagramViewKind } from './view-kind';

/** Deployment diagrams for the registry of a program. */
export const deploymentDiagramKind: DiagramKind<DeploymentDiagram, DeploymentDiagramLayout> = {
  ...deploymentDiagramViewKind,
  importers: [deploymentDiagramComposeImporter],
};
