import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { activityDiagramAnnotations } from './annotations';
import { renderActivityDiagramDiffSvg } from './compare';
import { diffActivityDiagrams } from './diff';
import { layoutActivityDiagram, type ActivityDiagramLayout } from './layout';
import { renderActivityDiagramMarkdown } from './markdown';
import { renderActivityDiagramMermaid } from './mermaid';
import { renderActivityDiagramPlantUml } from './plantuml';
import { ACTIVITY_DIAGRAM_KIND, ACTIVITY_DIAGRAM_VERSION, type ActivityDiagram } from './model';
import { activityDiagramPart } from './part';
import { parseActivityDiagram } from './parse';
import { serializeActivityDiagram, serializeActivityDiagramJson } from './serialize';
import { renderActivityDiagramSvg } from './svg';
import { validateActivityDiagram } from './validate';

const LISTS = ['lanes', 'nodes', 'flows', 'annotations'] as const;

/** Activity diagrams as a kind. */
export const activityDiagramKind: DiagramKind<ActivityDiagram, ActivityDiagramLayout> = {
  id: ACTIVITY_DIAGRAM_KIND,
  label: 'activity diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: ACTIVITY_DIAGRAM_KIND,
    version: ACTIVITY_DIAGRAM_VERSION,
    name,
    nodes: [],
    flows: [],
  }),
  parse: (text) => ({ model: parseActivityDiagram(text), notes: [] }),
  serialize: serializeActivityDiagram,
  validate: validateActivityDiagram,
  layout: layoutActivityDiagram,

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

  svg: renderActivityDiagramSvg,
  annotations: activityDiagramAnnotations,

  diff: diffActivityDiagrams,
  diffSvg: renderActivityDiagramDiffSvg,
  part: activityDiagramPart,
  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderActivityDiagramMermaid(model),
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
          content: renderActivityDiagramPlantUml(model),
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
          content: renderActivityDiagramMarkdown(model, options),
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
          content: serializeActivityDiagramJson(model),
        },
      ],
    },
  ],
};
