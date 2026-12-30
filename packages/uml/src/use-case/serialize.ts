import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { UseCaseDiagram, UseCaseElement, UseCaseRelation } from './model';
import { parentsOfUseCases } from './systems';

/**
 * The file of a use case diagram, the same bytes for the same model (ADR 0002, rules 9 and 10).
 * The keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeUseCaseDiagram(diagram: UseCaseDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a use case diagram, with the fields of the file (ADR 0005). */
export function serializeUseCaseDiagramJson(diagram: UseCaseDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: UseCaseDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  const parents = parentsOfUseCases(diagram.elements);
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
 * What the reader would refuse is not written: the position of a system that use cases lie in, and
 * the stereotype of another type than an actor.
 */
function elementEntry(element: UseCaseElement, holdsUseCases: boolean): object {
  const follows = element.type === 'system' && holdsUseCases;
  const position = !follows && element.position ? roundPoint(element.position) : undefined;
  return omitUnset({
    id: element.id,
    type: element.type === 'use-case' ? undefined : element.type,
    name: element.name,
    stereotype: element.type === 'actor' ? element.stereotype : undefined,
    description: element.description,
    color: element.color,
    position: position && { x: position.x, y: position.y },
    parent: element.parent,
  });
}

function relationEntry({ id, kind, from, to, label }: UseCaseRelation): object {
  return omitUnset({ id, kind, from, to, label });
}
