import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { classDiagramAnnotations } from './annotations';
import { renderClassDiagramDiffSvg } from './compare';
import { diffClassDiagrams } from './diff';
import { type ClassDiagramLayout, layoutClassDiagram } from './layout';
import { renderClassDiagramMarkdown } from './markdown';
import { renderClassDiagramMermaid } from './mermaid';
import { classDiagramMermaidImporter } from './mermaid-read';
import { CLASS_DIAGRAM_KIND, CLASS_DIAGRAM_VERSION, type ClassDiagram } from './model';
import { parseClassDiagram } from './parse';
import { renderClassDiagramPlantUml } from './plantuml';
import { classDiagramPart } from './part';
import { serializeClassDiagram, serializeClassDiagramJson } from './serialize';
import { renderClassDiagramSvg } from './svg';
import { validateClassDiagram } from './validate';

const LISTS = ['packages', 'classes', 'relations', 'annotations'] as const;

/** Class diagrams for the registry of a program. */
export const classDiagramKind: DiagramKind<ClassDiagram, ClassDiagramLayout> = {
  id: CLASS_DIAGRAM_KIND,
  label: 'class diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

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
      const index = (model[list] ?? []).findIndex(({ id }) => id === elementId);
      if (index >= 0) return [list, index];
    }
    return undefined;
  },
  elementAt(model, [list, index]) {
    const known = LISTS.find((name) => name === list);
    return known && typeof index === 'number' ? model[known]?.[index]?.id : undefined;
  },

  annotations: classDiagramAnnotations,

  diff: diffClassDiagrams,
  diffSvg: renderClassDiagramDiffSvg,
  part: classDiagramPart,

  svg: renderClassDiagramSvg,
  importers: [classDiagramMermaidImporter],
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
      id: 'plantuml',
      label: 'PlantUML',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.puml`,
          mediaType: 'text/x-plantuml',
          content: renderClassDiagramPlantUml(model),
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
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.uml.json`,
          mediaType: 'application/json',
          content: serializeClassDiagramJson(model),
        },
      ],
    },
  ],
};
