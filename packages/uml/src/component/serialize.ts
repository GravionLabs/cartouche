import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { ComponentDiagram, ComponentElement, ComponentRelation } from './model';

/**
 * The file of a component diagram, the same bytes for the same model (ADR 0002, rules 9 and 10).
 * The keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeComponentDiagram(diagram: ComponentDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a component diagram, with the fields of the file (ADR 0005). */
export function serializeComponentDiagramJson(diagram: ComponentDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: ComponentDiagram): object {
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
 * What the reader would refuse is not written: the position of an element that others lie in, and
 * the stereotype of another type than a component.
 */
function elementEntry(element: ComponentElement, holdsOthers: boolean): object {
  const position = !holdsOthers && element.position ? roundPoint(element.position) : undefined;
  return omitUnset({
    id: element.id,
    type: element.type === 'component' ? undefined : element.type,
    name: element.name,
    stereotype: element.type === 'component' ? element.stereotype : undefined,
    description: element.description,
    color: element.color,
    position: position && { x: position.x, y: position.y },
    parent: element.parent,
  });
}

function relationEntry({ id, kind, from, to, label }: ComponentRelation): object {
  return omitUnset({ id, kind, from, to, label });
}
