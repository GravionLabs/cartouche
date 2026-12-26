import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  type DeploymentDiagram,
} from './model';
import { parseDeploymentDiagram } from './parse';
import { serializeDeploymentDiagram, serializeDeploymentDiagramJson } from './serialize';
import { validateDeploymentDiagram } from './validate';

const LISTS = ['elements', 'relations'] as const;

/**
 * What deployment diagrams offer of their kind so far. Layout and drawing are missing, so no program
 * can register it yet.
 */
export const deploymentDiagramKind: Omit<DiagramKind<DeploymentDiagram>, 'layout' | 'svg'> = {
  id: DEPLOYMENT_DIAGRAM_KIND,
  label: 'deployment diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: DEPLOYMENT_DIAGRAM_KIND,
    version: DEPLOYMENT_DIAGRAM_VERSION,
    name,
    elements: [],
    relations: [],
  }),
  parse: (text) => ({ model: parseDeploymentDiagram(text), notes: [] }),
  serialize: serializeDeploymentDiagram,
  validate: validateDeploymentDiagram,

  pathOf(model, elementId): DocumentPath | undefined {
    for (const list of LISTS) {
      const index = model[list].findIndex(({ id }) => id === elementId);
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known][index]?.id : undefined;
  },

  exporters: [
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.uml.json`,
          mediaType: 'application/json',
          content: serializeDeploymentDiagramJson(model),
        },
      ],
    },
  ],
};
