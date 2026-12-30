import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';

/**
 * The file of a data flow diagram, the same bytes for the same model (ADR 0002, rules 9 and 10).
 * The keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeDataFlowDiagram(diagram: DataFlowDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a data flow diagram, with the fields of the file (ADR 0005). */
export function serializeDataFlowDiagramJson(diagram: DataFlowDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: DataFlowDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  const parents = new Set(diagram.elements.map(({ parent }) => parent));
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    elements: diagram.elements.map((e) => elementEntry(e, parents.has(e.id))),
    flows: diagram.flows.map(flowEntry),
    annotations: annotationEntries(diagram),
  });
}

/** The position of a boundary that others lie in is not written: the reader would refuse it. */
function elementEntry(element: DataFlowElement, holdsOthers: boolean): object {
  const { id, type, name, description, color, parent } = element;
  const placed = !(holdsOthers && type === 'boundary');
  const position = placed && element.position ? roundPoint(element.position) : undefined;
  return omitUnset({
    id,
    type: type === 'process' ? undefined : type,
    name,
    description,
    color,
    position: position && { x: position.x, y: position.y },
    parent,
  });
}

function flowEntry({ id, from, to, text, protocol }: DataFlow): object {
  return omitUnset({ id, from, to, text, protocol });
}
