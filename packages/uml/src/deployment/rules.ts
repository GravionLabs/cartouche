// What may lie in what, and what a relation may connect; the findings and the edits share it.

import type { DeploymentElementType, DeploymentRelationKind } from './model';

/** Nodes lie in nodes, artifacts in nodes; nothing lies in an artifact. */
export const mayLieIn = (_type: DeploymentElementType, parent: DeploymentElementType): boolean =>
  parent === 'node';

/** A `communication-path` connects nodes, `depends-on` artifacts; the same at both ends. */
export const fitsRelationEnd = (
  kind: DeploymentRelationKind,
  type: DeploymentElementType,
): boolean => type === (kind === 'communication-path' ? 'node' : 'artifact');
