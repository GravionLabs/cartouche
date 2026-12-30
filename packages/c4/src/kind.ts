import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { c4DiagramAnnotations } from './annotations';
import { renderC4DiagramDiffSvg } from './compare';
import { diffC4Diagrams } from './diff';
import { type C4DiagramLayout, layoutC4Diagram } from './layout';
import { renderC4DiagramMarkdown } from './markdown';
import { renderC4DiagramMermaid } from './mermaid';
import { C4_DIAGRAM_KIND, C4_DIAGRAM_VERSION, type C4Diagram } from './model';
import { parseC4Diagram } from './parse';
import { renderC4DiagramPlantUml } from './plantuml';
import { serializeC4Diagram, serializeC4DiagramJson } from './serialize';
import { renderC4DiagramSvg } from './svg';
import { validateC4Diagram } from './validate';

const LISTS = ['elements', 'relations', 'annotations'] as const;

/** What C4 diagrams offer of their kind. */
export const c4DiagramKind: DiagramKind<C4Diagram, C4DiagramLayout> = {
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
  layout: layoutC4Diagram,
  svg: renderC4DiagramSvg,
  validate: validateC4Diagram,
  diff: diffC4Diagrams,
  diffSvg: renderC4DiagramDiffSvg,

  pathOf(model, elementId): DocumentPath | undefined {
    for (const list of LISTS) {
      const index = model[list]?.findIndex(({ id }) => id === elementId);
      if (index !== undefined && index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known]?.[index]?.id : undefined;
  },

  annotations: c4DiagramAnnotations,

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
      id: 'plantuml',
      label: 'PlantUML',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.puml`,
          mediaType: 'text/x-plantuml',
          content: renderC4DiagramPlantUml(model),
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
