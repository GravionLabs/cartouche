import { type DocumentPath, readAnnotations } from '@gravionlabs/cartouche-format';
import { mindMapAnnotations } from './annotations';
import { FIELDS } from './fields';
import { MIND_MAP_KIND, MIND_MAP_VERSION, type MindMap, type MindMapNode } from './model';
import { color, compact, element, idReader, list, optional, readDocument, required } from './read';

/**
 * A mind map from its text, YAML or JSON, all or nothing (ADR 0002, rule 12). How deep the tree may
 * be follows from `YAML_LIMITS.maxDepth`, which `readDocument` applies.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseMindMap(text: string): MindMap {
  const file = readDocument(text, MIND_MAP_KIND, MIND_MAP_VERSION, 'mind map', FIELDS.diagram);
  const id = idReader();

  const node = (value: unknown, at: DocumentPath): MindMapNode => {
    const record = element(value, FIELDS.node, at);
    return compact<MindMapNode>({
      id: id(record, at),
      text: required(record['text'], [...at, 'text']),
      color: color(record['color'], [...at, 'color']),
      children: list(record['children'], [...at, 'children'], node),
    });
  };

  return compact<MindMap>({
    kind: MIND_MAP_KIND,
    version: MIND_MAP_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    root: node(file['root'], ['root']),
    annotations: readAnnotations(file['annotations'], id, mindMapAnnotations),
  });
}
