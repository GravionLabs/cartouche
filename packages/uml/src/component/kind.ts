import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { type ComponentDiagramLayout, layoutComponentDiagram } from './layout';
import { renderComponentDiagramMarkdown } from './markdown';
import { renderComponentDiagramMermaid } from './mermaid';
import { COMPONENT_DIAGRAM_KIND, COMPONENT_DIAGRAM_VERSION, type ComponentDiagram } from './model';
import { parseComponentDiagram } from './parse';
import { serializeComponentDiagram, serializeComponentDiagramJson } from './serialize';
import { renderComponentDiagramSvg } from './svg';

const LISTS = ['elements', 'relations'] as const;

/**
 * What component diagrams offer of their kind so far. Validation is missing, so no program can
 * register it yet.
 */
export const componentDiagramKind: Omit<
  DiagramKind<ComponentDiagram, ComponentDiagramLayout>,
  'validate'
> = {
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
  layout: layoutComponentDiagram,
  svg: renderComponentDiagramSvg,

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
