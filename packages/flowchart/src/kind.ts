import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { type FlowchartLayout, layoutFlowchart } from './layout';
import { FLOWCHART_KIND, FLOWCHART_VERSION, type Flowchart } from './model';
import { parseFlowchart } from './parse';
import { serializeFlowchart, serializeFlowchartJson } from './serialize';
import { renderFlowchartSvg } from './svg';
import { validateFlowchart } from './validate';

const LISTS = ['nodes', 'lines'] as const;

/** Flowcharts, as a kind of diagram. No program registers it yet. */
export const flowchartKind: DiagramKind<Flowchart, FlowchartLayout> = {
  id: FLOWCHART_KIND,
  label: 'Flowchart',
  filePatterns: ['*.flow.yaml', '*.flow.json'],

  create: (name) => ({
    kind: FLOWCHART_KIND,
    version: FLOWCHART_VERSION,
    name,
    nodes: [],
    lines: [],
  }),
  parse: (text) => ({ model: parseFlowchart(text), notes: [] }),
  serialize: serializeFlowchart,
  validate: validateFlowchart,
  layout: layoutFlowchart,
  svg: renderFlowchartSvg,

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
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.flow.json`,
          mediaType: 'application/json',
          content: serializeFlowchartJson(model),
        },
      ],
    },
  ],
};
