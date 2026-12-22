import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { type ClassDiagramLayout, layoutClassDiagram } from './layout';
import { renderClassDiagramMarkdown } from './markdown';
import { renderClassDiagramMermaid } from './mermaid';
import { CLASS_DIAGRAM_KIND, CLASS_DIAGRAM_VERSION, type ClassDiagram } from './model';
import { parseClassDiagram } from './parse';
import { serializeClassDiagram } from './serialize';
import { validateClassDiagram } from './validate';

const LISTS = ['packages', 'classes', 'relations'] as const;

/**
 * Class diagrams for the registry of a program. It reads, writes, validates and lays out; `svg`
 * (#24) fails until it exists.
 */
export const classDiagramKind: DiagramKind<ClassDiagram, ClassDiagramLayout> = {
  id: CLASS_DIAGRAM_KIND,
  label: 'Class diagram',
  filePatterns: ['*.uml.yaml'],

  create: (name) => ({
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name,
    packages: [],
    classes: [],
    relations: [],
  }),
  parse: (text) => ({ model: parseClassDiagram(text), notes: [] }),
  serialize: serializeClassDiagram,
  validate: validateClassDiagram,
  layout: layoutClassDiagram,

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

  svg: () => {
    throw new Error('Class diagrams cannot be drawn yet');
  },
  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderClassDiagramMermaid(model),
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
          content: renderClassDiagramMarkdown(model, options),
        },
      ],
    },
  ],
};
