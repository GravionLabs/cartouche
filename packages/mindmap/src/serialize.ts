import { annotationEntries, omitUnset, writeJson, writeYaml } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';

/**
 * The file of a mind map, the same bytes for the same model (ADR 0002, rules 9 and 10). The keys of
 * each mapping are built here in the order of `FIELDS`.
 */
export function serializeMindMap(mindMap: MindMap): string {
  return writeYaml(documentEntry(mindMap));
}

/** The JSON copy of a mind map, with the fields of the file (ADR 0005). */
export function serializeMindMapJson(mindMap: MindMap): string {
  return writeJson(documentEntry(mindMap));
}

function documentEntry(mindMap: MindMap): object {
  const { kind, version, name, description, root } = mindMap;
  const annotations = annotationEntries(mindMap);
  return omitUnset({ kind, version, name, description, root: nodeEntry(root), annotations });
}

function nodeEntry({ id, text, color, children }: MindMapNode): object {
  return omitUnset({ id, text, color, children: children.map(nodeEntry) });
}
