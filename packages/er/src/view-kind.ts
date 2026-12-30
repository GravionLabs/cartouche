import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { erDiagramAnnotations } from './annotations';
import { renderErDiagramDiffSvg } from './compare';
import { diffErDiagrams } from './diff';
import { type ErDiagramLayout, layoutErDiagram } from './layout';
import { renderErDiagramMarkdown } from './markdown';
import { renderErDiagramMermaid } from './mermaid';
import { renderErDiagramPlantUml } from './plantuml';
import { ER_DIAGRAM_KIND, ER_DIAGRAM_VERSION, type ErDiagram } from './model';
import { erDiagramPart } from './part';
import { parseErDiagram } from './parse';
import { serializeErDiagram, serializeErDiagramJson } from './serialize';
import { renderErDiagramSvg } from './svg';
import { validateErDiagram } from './validate';

const LISTS = ['entities', 'relationships', 'annotations'] as const;

/**
 * The kind without what reads files of other tools, for a program that only shows documents: its
 * bundle then does not carry the readers.
 */
export const erDiagramViewKind: DiagramKind<ErDiagram, ErDiagramLayout> = {
  id: ER_DIAGRAM_KIND,
  label: 'entity-relationship diagram',
  filePatterns: ['*.er.yaml', '*.er.json'],

  create: (name) => ({
    kind: ER_DIAGRAM_KIND,
    version: ER_DIAGRAM_VERSION,
    name,
    entities: [],
    relationships: [],
  }),
  parse: (text) => ({ model: parseErDiagram(text), notes: [] }),
  serialize: serializeErDiagram,
  validate: validateErDiagram,
  layout: layoutErDiagram,
  svg: renderErDiagramSvg,
  annotations: erDiagramAnnotations,
  diff: diffErDiagrams,
  diffSvg: renderErDiagramDiffSvg,
  part: erDiagramPart,

  pathOf(model, elementId): DocumentPath | undefined {
    for (const list of LISTS) {
      const index = model[list]?.findIndex(({ id }) => id === elementId) ?? -1;
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known]?.[index]?.id : undefined;
  },

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderErDiagramMermaid(model),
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
          content: renderErDiagramPlantUml(model),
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
          content: renderErDiagramMarkdown(model, options),
        },
      ],
    },
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.er.json`,
          mediaType: 'application/json',
          content: serializeErDiagramJson(model),
        },
      ],
    },
  ],
};
