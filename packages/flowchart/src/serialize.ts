import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { Flowchart, FlowchartLine, FlowchartNode } from './model';

/**
 * The file of a flowchart, the same bytes for the same model (ADR 0002, rules 9 and 10). The keys of
 * each mapping are built here in the order of `FIELDS`.
 */
export function serializeFlowchart(flowchart: Flowchart): string {
  return writeYaml(documentEntry(flowchart));
}

/** The JSON copy of a flowchart, with the fields of the file (ADR 0005). */
export function serializeFlowchartJson(flowchart: Flowchart): string {
  return writeJson(documentEntry(flowchart));
}

function documentEntry(flowchart: Flowchart): object {
  const { kind, version, name, description, direction, spacing } = flowchart;
  const parents = new Set(flowchart.nodes.map(({ parent }) => parent));
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    nodes: flowchart.nodes.map((node) => nodeEntry(node, parents.has(node.id))),
    lines: flowchart.lines.map(lineEntry),
    annotations: annotationEntries(flowchart),
  });
}

/** What the reader would refuse is not written: the shape of a group, and its position when others lie in it. */
function nodeEntry(node: FlowchartNode, holdsOthers: boolean): object {
  const group = node.type === 'group';
  const position = node.position && !(group && holdsOthers) ? roundPoint(node.position) : undefined;
  return omitUnset({
    id: node.id,
    type: group ? node.type : undefined,
    shape: group ? undefined : node.shape,
    text: node.text,
    color: node.color,
    position: position && { x: position.x, y: position.y },
    parent: node.parent,
  });
}

function lineEntry({ id, from, to, text, style, arrow }: FlowchartLine): object {
  return omitUnset({ id, from, to, text, style, arrow });
}
