import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { renderDataFlowDiagramDiffSvg } from './compare';
import { diffDataFlowDiagrams } from './diff';
import { type DataFlowDiagramLayout, layoutDataFlowDiagram } from './layout';
import { DATA_FLOW_DIAGRAM_KIND, DATA_FLOW_DIAGRAM_VERSION, type DataFlowDiagram } from './model';
import { parseDataFlowDiagram } from './parse';
import { serializeDataFlowDiagram } from './serialize';
import { renderDataFlowDiagramSvg } from './svg';
import { validateDataFlowDiagram } from './validate';

const LISTS = ['elements', 'flows'] as const;

/** Data flow diagrams, as a kind of diagram that no program can register: what it omits is missing. */
export const dataFlowDiagramKind: Omit<
  DiagramKind<DataFlowDiagram, DataFlowDiagramLayout>,
  'exporters'
> = {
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
      const index = model[list].findIndex(({ id }) => id === elementId);
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known][index]?.id : undefined;
  },
};
