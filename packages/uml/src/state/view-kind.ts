import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { stateDiagramAnnotations } from './annotations';
import { renderStateDiagramDiffSvg } from './compare';
import { diffStateDiagrams } from './diff';
import { layoutStateDiagram, type StateDiagramLayout } from './layout';
import { renderStateDiagramMarkdown } from './markdown';
import { renderStateDiagramMermaid } from './mermaid';
import { renderStateDiagramPlantUml } from './plantuml';
import { STATE_DIAGRAM_KIND, STATE_DIAGRAM_VERSION, type StateDiagram } from './model';
import { stateDiagramPart } from './part';
import { parseStateDiagram } from './parse';
import { serializeStateDiagram, serializeStateDiagramJson } from './serialize';
import { renderStateDiagramSvg } from './svg';
import { validateStateDiagram } from './validate';

const LISTS = ['states', 'transitions', 'annotations'] as const;

/**
 * The kind without what reads files of other tools, for a program that only shows documents: its
 * bundle then does not carry the reader.
 */
export const stateDiagramViewKind: DiagramKind<StateDiagram, StateDiagramLayout> = {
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
  layout: layoutStateDiagram,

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

  svg: renderStateDiagramSvg,
  annotations: stateDiagramAnnotations,

  diff: diffStateDiagrams,
  diffSvg: renderStateDiagramDiffSvg,
  part: stateDiagramPart,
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
      id: 'plantuml',
      label: 'PlantUML',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.puml`,
          mediaType: 'text/x-plantuml',
          content: renderStateDiagramPlantUml(model),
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
