import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { deploymentDiagramAnnotations } from './annotations';
import { renderDeploymentDiagramDiffSvg } from './compare';
import { diffDeploymentDiagrams } from './diff';
import { type DeploymentDiagramLayout, layoutDeploymentDiagram } from './layout';
import { renderDeploymentDiagramMarkdown } from './markdown';
import { renderDeploymentDiagramMermaid } from './mermaid';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  type DeploymentDiagram,
} from './model';
import { parseDeploymentDiagram } from './parse';
import { deploymentDiagramPart } from './part';
import { renderDeploymentDiagramPlantUml } from './plantuml';
import { serializeDeploymentDiagram, serializeDeploymentDiagramJson } from './serialize';
import { renderDeploymentDiagramSvg } from './svg';
import { validateDeploymentDiagram } from './validate';

const LISTS = ['elements', 'relations', 'annotations'] as const;

/** What deployment diagrams offer of their kind, without the reader of Compose files. */
export const deploymentDiagramViewKind: DiagramKind<DeploymentDiagram, DeploymentDiagramLayout> = {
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
  layout: layoutDeploymentDiagram,
  svg: renderDeploymentDiagramSvg,
  diff: diffDeploymentDiagrams,
  diffSvg: renderDeploymentDiagramDiffSvg,
  part: deploymentDiagramPart,

  pathOf(model, elementId): DocumentPath | undefined {
    for (const list of LISTS) {
      const index = (model[list] ?? []).findIndex(({ id }) => id === elementId);
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known]?.[index]?.id : undefined;
  },

  annotations: deploymentDiagramAnnotations,

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderDeploymentDiagramMermaid(model),
        },
      ],
    },
    {
      id: 'plantuml',
      label: 'PlantUML',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.puml`,
          mediaType: 'text/x-plantuml',
          content: renderDeploymentDiagramPlantUml(model),
        },
      ],
    },
    {
      id: 'markdown',
      label: 'Markdown',
      export: (model, options) => [
        {
          name: `${options.baseName}.md`,
          mediaType: 'text/markdown',
          content: renderDeploymentDiagramMarkdown(model, options),
        },
      ],
    },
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
