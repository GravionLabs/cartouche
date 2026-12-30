import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { dataFlowDiagramAnnotations } from './annotations';
import { renderDataFlowDiagramDiffSvg } from './compare';
import { diffDataFlowDiagrams } from './diff';
import { type DataFlowDiagramLayout, layoutDataFlowDiagram } from './layout';
import { renderDataFlowDiagramMarkdown } from './markdown';
import { renderDataFlowDiagramMermaid } from './mermaid';
import { DATA_FLOW_DIAGRAM_KIND, DATA_FLOW_DIAGRAM_VERSION, type DataFlowDiagram } from './model';
import { parseDataFlowDiagram } from './parse';
import { renderDataFlowDiagramPlantUml } from './plantuml';
import { serializeDataFlowDiagram, serializeDataFlowDiagramJson } from './serialize';
import { renderDataFlowDiagramSvg } from './svg';
import { validateDataFlowDiagram } from './validate';

const LISTS = ['elements', 'flows', 'annotations'] as const;

/** Data flow diagrams, as a kind of diagram. */
export const dataFlowDiagramKind: DiagramKind<DataFlowDiagram, DataFlowDiagramLayout> = {
  id: DATA_FLOW_DIAGRAM_KIND,
  label: 'Data flow diagram',
  filePatterns: ['*.dfd.yaml', '*.dfd.json'],

  create: (name) => ({
    kind: DATA_FLOW_DIAGRAM_KIND,
    version: DATA_FLOW_DIAGRAM_VERSION,
    name,
    elements: [],
    flows: [],
  }),
  parse: (text) => ({ model: parseDataFlowDiagram(text), notes: [] }),
  serialize: serializeDataFlowDiagram,
  layout: layoutDataFlowDiagram,
  svg: renderDataFlowDiagramSvg,
  validate: validateDataFlowDiagram,
  diff: diffDataFlowDiagrams,
  diffSvg: renderDataFlowDiagramDiffSvg,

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

  annotations: dataFlowDiagramAnnotations,

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderDataFlowDiagramMermaid(model),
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
          content: renderDataFlowDiagramPlantUml(model),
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
          content: renderDataFlowDiagramMarkdown(model),
        },
      ],
    },
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.dfd.json`,
          mediaType: 'application/json',
          content: serializeDataFlowDiagramJson(model),
        },
      ],
    },
  ],
};
