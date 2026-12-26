import type { DiagramKind } from '@gravionlabs/cartouche-format';
import { carrySequenceElements } from './carry';
import { copySequenceElements } from './clipboard';
import { renderSequenceDiagramDiffSvg } from './compare';
import { diffSequenceDiagrams } from './diff';
import { sequenceElements } from './elements';
import { layoutSequenceDiagram, type SequenceDiagramLayout } from './layout';
import { renderSequenceDiagramMarkdown } from './markdown';
import { renderSequenceDiagramMermaid } from './mermaid';
import { sequenceDiagramMermaidImporter } from './mermaid-read';
import { SEQUENCE_DIAGRAM_KIND, SEQUENCE_DIAGRAM_VERSION, type SequenceDiagram } from './model';
import { parseSequenceDiagram } from './parse';
import { renderSequenceDiagramPlantUml } from './plantuml';
import { serializeSequenceDiagram, serializeSequenceDiagramJson } from './serialize';
import { renderSequenceDiagramSvg } from './svg';
import { validateSequenceDiagram } from './validate';

/** Sequence diagrams for the registry of a program. */
export const sequenceDiagramKind: DiagramKind<SequenceDiagram, SequenceDiagramLayout> = {
  id: SEQUENCE_DIAGRAM_KIND,
  label: 'sequence diagram',
  filePatterns: ['*.uml.yaml', '*.uml.json'],

  create: (name) => ({
    kind: SEQUENCE_DIAGRAM_KIND,
    version: SEQUENCE_DIAGRAM_VERSION,
    name,
    participants: [],
    messages: [],
  }),
  parse: (text) => ({ model: parseSequenceDiagram(text), notes: [] }),
  serialize: serializeSequenceDiagram,
  validate: validateSequenceDiagram,
  layout: layoutSequenceDiagram,

  pathOf: (model, elementId) =>
    sequenceElements(model).find((element) => element.elementId === elementId)?.path,
  /** The innermost element that holds the value at the path. */
  elementAt(model, path) {
    let innermost: { elementId: string; path: readonly unknown[] } | undefined;
    for (const element of sequenceElements(model)) {
      if (
        element.path.every((step, i) => path[i] === step) &&
        element.path.length > (innermost?.path.length ?? 0)
      ) {
        innermost = element;
      }
    }
    return innermost?.elementId;
  },

  carry: carrySequenceElements,
  diff: diffSequenceDiagrams,
  diffSvg: renderSequenceDiagramDiffSvg,
  // What a copy takes is what takes part.
  part: copySequenceElements,

  svg: renderSequenceDiagramSvg,
  importers: [sequenceDiagramMermaidImporter],
  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderSequenceDiagramMermaid(model),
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
          content: renderSequenceDiagramPlantUml(model),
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
          content: renderSequenceDiagramMarkdown(model, options),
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
          content: serializeSequenceDiagramJson(model),
        },
      ],
    },
  ],
};
