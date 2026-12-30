// A module of its own: a bundle that only takes `deploymentDiagramViewKind` then leaves the reader and `part` out.

import type { DiagramKind } from '@gravionlabs/cartouche-format';
import { deploymentDiagramComposeImporter } from './compose-read';
import type { DeploymentDiagramLayout } from './layout';
import type { DeploymentDiagram } from './model';
import { deploymentDiagramPart } from './part';
import { deploymentDiagramViewKind } from './view-kind';

/** Deployment diagrams for the registry of a program. */
export const deploymentDiagramKind: DiagramKind<DeploymentDiagram, DeploymentDiagramLayout> = {
  ...deploymentDiagramViewKind,
  part: deploymentDiagramPart,
  importers: [deploymentDiagramComposeImporter],
};
