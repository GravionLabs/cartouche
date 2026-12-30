import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import {
  type ActivityDiagram,
  type ActivityFlow,
  type ActivityLane,
  type ActivityNode,
  mayHaveName,
} from './model';

/**
 * The file of an activity diagram, the same bytes for the same model (ADR 0002, rules 9 and 10). The
 * keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeActivityDiagram(diagram: ActivityDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of an activity diagram, with the fields of the file (ADR 0005). */
export function serializeActivityDiagramJson(diagram: ActivityDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: ActivityDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    lanes: diagram.lanes?.map(laneEntry),
    nodes: diagram.nodes.map(nodeEntry),
    flows: diagram.flows.map(flowEntry),
    annotations: annotationEntries(diagram),
  });
}

function laneEntry({ id, name }: ActivityLane): object {
  return { id, name };
}

/** A name on a type that has none is not written, as the reader would refuse it. */
function nodeEntry(node: ActivityNode): object {
  const position = node.position && roundPoint(node.position);
  return omitUnset({
    id: node.id,
    type: node.type === 'action' ? undefined : node.type,
    name: mayHaveName(node.type) ? node.name : undefined,
    description: node.description,
    color: node.color,
    position: position && { x: position.x, y: position.y },
    lane: node.lane,
  });
}

function flowEntry({ id, from, to, guard }: ActivityFlow): object {
  return omitUnset({ id, from, to, guard });
}
