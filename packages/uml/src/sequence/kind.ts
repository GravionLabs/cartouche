import type { DiagramKind } from '@gravionlabs/cartouche-format';
import { sequenceElements } from './elements';
import { renderSequenceDiagramMarkdown } from './markdown';
import { renderSequenceDiagramMermaid } from './mermaid';
import { SEQUENCE_DIAGRAM_KIND, SEQUENCE_DIAGRAM_VERSION, type SequenceDiagram } from './model';
import { parseSequenceDiagram } from './parse';
import { serializeSequenceDiagram } from './serialize';
import { validateSequenceDiagram } from './validate';

/**
 * Sequence diagrams for the registry of a program. It reads, writes and validates; `layout` and
 * `svg` fail until they exist.
 */
export const sequenceDiagramKind: DiagramKind<SequenceDiagram> = {
  id: SEQUENCE_DIAGRAM_KIND,
  label: 'Sequence diagram',
  filePatterns: ['*.uml.yaml'],

  create: (name) => ({
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name,
    participants: [],
    messages: [],
  }),
  parse: (text) => ({ model: parseSequenceDiagram(text), notes: [] }),
  serialize: serializeSequenceDiagram,
  validate: validateSequenceDiagram,
  layout: () => {
    throw new Error('The layout of sequence diagrams does not exist yet');
  },

  pathOf: (model, elementId) =>
    sequenceElements(model).find((element) => element.elementId === elementId)?.path,
  /** The innermost element that holds the value at the path. */
  elementAt(model, path) {
    let innermost: { elementId: string; path: readonly unknown[] } | undefined;
    for (const element of sequenceElements(model)) {
      if (
        element.path.every((step, i) => path[i] === step) &&
        element.path.length > (innermost?.path.length ?? 0)
      ) {
        innermost = element;
      }
    }
    return innermost?.elementId;
  },

  svg: () => {
    throw new Error('Sequence diagrams cannot be drawn yet');
  },
  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderSequenceDiagramMermaid(model),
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
          content: renderSequenceDiagramMarkdown(model, options),
        },
      ],
    },
  ],
};
