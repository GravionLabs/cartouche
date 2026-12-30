import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { C4Diagram, C4Element, C4Relation } from './model';

/**
 * The file of a C4 diagram, the same bytes for the same model (ADR 0002, rules 9 and 10). The keys
 * of each mapping are built here in the order of `FIELDS`.
 */
export function serializeC4Diagram(diagram: C4Diagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a C4 diagram, with the fields of the file (ADR 0005). */
export function serializeC4DiagramJson(diagram: C4Diagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: C4Diagram): object {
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
    relations: diagram.relations.map(relationEntry),
    annotations: annotationEntries(diagram),
  });
}

/**
 * What the reader would refuse is not written: the position of a boundary that others lie in, and
 * the technology and shape of another type than a container.
 */
function elementEntry(element: C4Element, holdsOthers: boolean): object {
  const placed = !(holdsOthers && element.type === 'boundary');
  const position = placed && element.position ? roundPoint(element.position) : undefined;
  const container = element.type === 'container';
  return omitUnset({
    id: element.id,
    type: element.type === 'system' ? undefined : element.type,
    name: element.name,
    external: element.external || undefined,
    technology: container ? element.technology : undefined,
    shape: container ? element.shape : undefined,
    description: element.description,
    color: element.color,
    position: position && { x: position.x, y: position.y },
    parent: element.parent,
  });
}

function relationEntry({ id, from, to, text, technology }: C4Relation): object {
  return omitUnset({ id, from, to, text, technology });
}
