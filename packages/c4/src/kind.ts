import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { renderC4DiagramMarkdown } from './markdown';
import { renderC4DiagramMermaid } from './mermaid';
import { C4_DIAGRAM_KIND, C4_DIAGRAM_VERSION, type C4Diagram } from './model';
import { parseC4Diagram } from './parse';
import { serializeC4Diagram, serializeC4DiagramJson } from './serialize';
import { validateC4Diagram } from './validate';

const LISTS = ['elements', 'relations'] as const;

/**
 * What C4 diagrams offer of their kind so far. Layout and drawing are missing, so no program
 * can register it yet.
 */
export const c4DiagramKind: Omit<DiagramKind<C4Diagram>, 'layout' | 'svg'> = {
  id: C4_DIAGRAM_KIND,
  label: 'C4 diagram',
  filePatterns: ['*.c4.yaml', '*.c4.json'],

  create: (name) => ({
    kind: C4_DIAGRAM_KIND,
    version: C4_DIAGRAM_VERSION,
    name,
    elements: [],
    relations: [],
  }),
  parse: (text) => ({ model: parseC4Diagram(text), notes: [] }),
  serialize: serializeC4Diagram,
  validate: validateC4Diagram,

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
          content: renderC4DiagramMermaid(model),
        },
      ],
    },
    {
      id: 'markdown',
      label: 'Markdown',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.md`,
          mediaType: 'text/markdown',
          content: renderC4DiagramMarkdown(model),
        },
      ],
    },
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.c4.json`,
          mediaType: 'application/json',
          content: serializeC4DiagramJson(model),
        },
      ],
    },
  ],
};
