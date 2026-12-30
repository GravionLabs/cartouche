import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { componentDiagramAnnotations } from './annotations';
import { renderComponentDiagramDiffSvg } from './compare';
import { diffComponentDiagrams } from './diff';
import { type ComponentDiagramLayout, layoutComponentDiagram } from './layout';
import { renderComponentDiagramMarkdown } from './markdown';
import { renderComponentDiagramMermaid } from './mermaid';
import { renderComponentDiagramPlantUml } from './plantuml';
import { COMPONENT_DIAGRAM_KIND, COMPONENT_DIAGRAM_VERSION, type ComponentDiagram } from './model';
import { componentDiagramPart } from './part';
import { parseComponentDiagram } from './parse';
import { serializeComponentDiagram, serializeComponentDiagramJson } from './serialize';
import { renderComponentDiagramSvg } from './svg';
import { validateComponentDiagram } from './validate';

const LISTS = ['elements', 'relations', 'annotations'] as const;

/** Component diagrams as a kind. */
export const componentDiagramKind: DiagramKind<ComponentDiagram, ComponentDiagramLayout> = {
  id: COMPONENT_DIAGRAM_KIND,
  label: 'component diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: COMPONENT_DIAGRAM_KIND,
    version: COMPONENT_DIAGRAM_VERSION,
    name,
    elements: [],
    relations: [],
  }),
  parse: (text) => ({ model: parseComponentDiagram(text), notes: [] }),
  serialize: serializeComponentDiagram,
  validate: validateComponentDiagram,
  layout: layoutComponentDiagram,
  svg: renderComponentDiagramSvg,
  diff: diffComponentDiagrams,
  diffSvg: renderComponentDiagramDiffSvg,
  part: componentDiagramPart,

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

  annotations: componentDiagramAnnotations,

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderComponentDiagramMermaid(model),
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
          content: renderComponentDiagramPlantUml(model),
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
          content: renderComponentDiagramMarkdown(model, options),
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
          content: serializeComponentDiagramJson(model),
        },
      ],
    },
  ],
};
