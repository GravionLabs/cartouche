import type {
  DeploymentElement,
  DeploymentElementType,
  DeploymentRelationKind,
} from '@gravionlabs/cartouche-uml';

/** What an element of each type is called. */
export const TYPE_TEXTS: Readonly<Record<DeploymentElementType, string>> = {
  node: 'Node',
  artifact: 'Artifact',
};

export const RELATION_TEXTS: Readonly<Record<DeploymentRelationKind, string>> = {
  'communication-path': 'Communication path',
  'depends-on': 'Dependency',
};

/** A name on one line. */
export const elementName = ({ name }: DeploymentElement): string => name.replace(/\s*\n\s*/g, ' ');
