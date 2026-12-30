import {
  annotationEntries,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { DeploymentDiagram, DeploymentElement, DeploymentRelation } from './model';

/**
 * The file of a deployment diagram, the same bytes for the same model (ADR 0002, rules 9 and 10).
 * The keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeDeploymentDiagram(diagram: DeploymentDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of a deployment diagram, with the fields of the file (ADR 0005). */
export function serializeDeploymentDiagramJson(diagram: DeploymentDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: DeploymentDiagram): object {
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
 * the stereotype of an artifact.
 */
function elementEntry(element: DeploymentElement, holdsOthers: boolean): object {
  const position = !holdsOthers && element.position ? roundPoint(element.position) : undefined;
  return omitUnset({
    id: element.id,
    type: element.type === 'node' ? undefined : element.type,
    name: element.name,
    stereotype: element.type === 'node' ? element.stereotype : undefined,
    description: element.description,
    color: element.color,
    position: position && { x: position.x, y: position.y },
    parent: element.parent,
  });
}

function relationEntry({ id, kind, from, to, label }: DeploymentRelation): object {
  return omitUnset({ id, kind, from, to, label });
}
