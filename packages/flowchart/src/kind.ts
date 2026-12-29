import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { renderFlowchartMarkdown } from './markdown';
import { renderFlowchartMermaid } from './mermaid';
import { FLOWCHART_KIND, FLOWCHART_VERSION, type Flowchart } from './model';
import { parseFlowchart } from './parse';
import { renderFlowchartPlantUml } from './plantuml';
import { serializeFlowchart, serializeFlowchartJson } from './serialize';
import { validateFlowchart } from './validate';

const LISTS = ['nodes', 'lines'] as const;

/**
 * What flowcharts offer of their kind so far. Layout and drawing are missing, so no program can
 * register it yet.
 */
export const flowchartKind: Omit<DiagramKind<Flowchart>, 'layout' | 'svg'> = {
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
          content: renderFlowchartMermaid(model),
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
          content: renderFlowchartPlantUml(model),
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
          content: renderFlowchartMarkdown(model, baseName),
        },
      ],
    },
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
