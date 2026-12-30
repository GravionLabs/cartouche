import type { DiagramKind, DocumentPath } from '@gravionlabs/cartouche-format';
import { mindMapAnnotations } from './annotations';
import { renderMindMapDiffSvg } from './compare';
import { diffMindMaps } from './diff';
import { layoutMindMap, type MindMapLayout } from './layout';
import { renderMindMapMarkdown } from './markdown';
import { renderMindMapMermaid } from './mermaid';
import { MIND_MAP_KIND, MIND_MAP_VERSION, type MindMap, type MindMapNode } from './model';
import { parseMindMap } from './parse';
import { renderMindMapPlantUml } from './plantuml';
import { serializeMindMap, serializeMindMapJson } from './serialize';
import { renderMindMapSvg } from './svg';
import { validateMindMap } from './validate';

/** The id of the root of a new mind map. */
const ROOT_ID = 'root';

/**
 * The kind without what reads files of other tools, for a program that only shows documents: its
 * bundle then does not carry the readers.
 */
export const mindMapViewKind: DiagramKind<MindMap, MindMapLayout> = {
  id: MIND_MAP_KIND,
  label: 'Mind map',
  filePatterns: ['*.mindmap.yaml', '*.mindmap.json'],

  create: (name) => ({
    kind: MIND_MAP_KIND,
    version: MIND_MAP_VERSION,
    name,
    root: { id: ROOT_ID, text: name, children: [] },
  }),
  parse: (text) => ({ model: parseMindMap(text), notes: [] }),
  serialize: serializeMindMap,
  layout: (model) => layoutMindMap(model),
  svg: renderMindMapSvg,
  diff: diffMindMaps,
  diffSvg: renderMindMapDiffSvg,
  validate: validateMindMap,
  annotations: mindMapAnnotations,

  pathOf(model, elementId) {
    const index = model.annotations?.findIndex(({ id }) => id === elementId) ?? -1;
    if (index >= 0) return ['annotations', index];
    const find = (node: MindMapNode, at: DocumentPath): DocumentPath | undefined => {
      if (node.id === elementId) return at;
      for (const [index, child] of node.children.entries()) {
        const found = find(child, [...at, 'children', index]);
        if (found) return found;
      }
      return undefined;
    };
    return find(model.root, ['root']);
  },
  elementAt(model, [top, ...rest]) {
    if (top === 'annotations') return model.annotations?.[rest[0] as number]?.id;
    if (top !== 'root') return undefined;
    let node: MindMapNode | undefined = model.root;
    // Each pair `children`, index goes one branch down; what follows is a field of that node.
    for (let i = 0; node && rest[i] === 'children' && typeof rest[i + 1] === 'number'; i += 2) {
      node = node.children[rest[i + 1] as number];
    }
    return node?.id;
  },

  exporters: [
    {
      id: 'mermaid',
      label: 'Mermaid',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mmd`,
          mediaType: 'text/vnd.mermaid',
          content: renderMindMapMermaid(model),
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
          content: renderMindMapPlantUml(model),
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
          content: renderMindMapMarkdown(model),
        },
      ],
    },
    {
      id: 'json',
      label: 'JSON',
      export: (model, { baseName }) => [
        {
          name: `${baseName}.mindmap.json`,
          mediaType: 'application/json',
          content: serializeMindMapJson(model),
        },
      ],
    },
  ],
};
