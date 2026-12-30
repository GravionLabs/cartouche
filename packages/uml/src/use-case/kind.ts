import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { useCaseDiagramAnnotations } from './annotations';
import { renderUseCaseDiagramDiffSvg } from './compare';
import { diffUseCaseDiagrams } from './diff';
import { layoutUseCaseDiagram, type UseCaseDiagramLayout } from './layout';
import { renderUseCaseDiagramMarkdown } from './markdown';
import { renderUseCaseDiagramMermaid } from './mermaid';
import { renderUseCaseDiagramPlantUml } from './plantuml';
import { USE_CASE_DIAGRAM_KIND, USE_CASE_DIAGRAM_VERSION, type UseCaseDiagram } from './model';
import { useCaseDiagramPart } from './part';
import { parseUseCaseDiagram } from './parse';
import { serializeUseCaseDiagram, serializeUseCaseDiagramJson } from './serialize';
import { renderUseCaseDiagramSvg } from './svg';
import { validateUseCaseDiagram } from './validate';

const LISTS = ['elements', 'relations', 'annotations'] as const;

/** Use case diagrams as a kind. */
export const useCaseDiagramKind: DiagramKind<UseCaseDiagram, UseCaseDiagramLayout> = {
  id: USE_CASE_DIAGRAM_KIND,
  label: 'use case diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: USE_CASE_DIAGRAM_KIND,
    version: USE_CASE_DIAGRAM_VERSION,
    name,
    elements: [],
    relations: [],
  }),
  parse: (text) => ({ model: parseUseCaseDiagram(text), notes: [] }),
  serialize: serializeUseCaseDiagram,
  validate: validateUseCaseDiagram,
  layout: layoutUseCaseDiagram,
  svg: renderUseCaseDiagramSvg,
  diff: diffUseCaseDiagrams,
  diffSvg: renderUseCaseDiagramDiffSvg,
  part: useCaseDiagramPart,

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

  annotations: useCaseDiagramAnnotations,

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderUseCaseDiagramMermaid(model),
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
          content: renderUseCaseDiagramPlantUml(model),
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
          content: renderUseCaseDiagramMarkdown(model, options),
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
          content: serializeUseCaseDiagramJson(model),
        },
      ],
    },
  ],
};
