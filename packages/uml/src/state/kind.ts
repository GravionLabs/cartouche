import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { renderStateDiagramMarkdown } from './markdown';
import { renderStateDiagramMermaid } from './mermaid';
import { STATE_DIAGRAM_KIND, STATE_DIAGRAM_VERSION, type StateDiagram } from './model';
import { parseStateDiagram } from './parse';
import { serializeStateDiagram, serializeStateDiagramJson } from './serialize';
import { validateStateDiagram } from './validate';

const LISTS = ['states', 'transitions'] as const;

/**
 * What state diagrams offer of their kind so far. Layout and drawing are missing, so no
 * program can register it yet.
 */
export const stateDiagramKind: Omit<DiagramKind<StateDiagram>, 'layout' | 'svg'> = {
  id: STATE_DIAGRAM_KIND,
  label: 'state diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: STATE_DIAGRAM_KIND,
    version: STATE_DIAGRAM_VERSION,
    name,
    states: [],
    transitions: [],
  }),
  parse: (text) => ({ model: parseStateDiagram(text), notes: [] }),
  serialize: serializeStateDiagram,
  validate: validateStateDiagram,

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
          content: renderStateDiagramMermaid(model),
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
          content: renderStateDiagramMarkdown(model, options),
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
          content: serializeStateDiagramJson(model),
        },
      ],
    },
  ],
};
