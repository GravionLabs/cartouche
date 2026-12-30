import {
  annotationEntries,
  type Point,
  omitUnset,
  roundPoint,
  writeJson,
  writeYaml,
} from '@gravionlabs/cartouche-format';
import type { Attribute, Entity, ErDiagram, Relationship } from './model';

/**
 * The file of an entity-relationship diagram, the same bytes for the same model (ADR 0002, rules 9
 * and 10). The keys of each mapping are built here in the order of `FIELDS`.
 */
export function serializeErDiagram(diagram: ErDiagram): string {
  return writeYaml(documentEntry(diagram));
}

/** The JSON copy of an entity-relationship diagram, with the fields of the file (ADR 0005). */
export function serializeErDiagramJson(diagram: ErDiagram): string {
  return writeJson(documentEntry(diagram));
}

function documentEntry(diagram: ErDiagram): object {
  const { kind, version, name, description, direction, spacing } = diagram;
  return omitUnset({
    kind,
    version,
    name,
    description,
    direction,
    spacing,
    entities: diagram.entities.map(entityEntry),
    relationships: diagram.relationships.map(relationshipEntry),
    annotations: annotationEntries(diagram),
  });
}

function entityEntry({ id, name, description, attributes, color, position }: Entity): object {
  return omitUnset({
    id,
    name,
    description,
    attributes: attributes.map(attributeEntry),
    color,
    position: position && pointEntry(position),
  });
}

function attributeEntry(attribute: Attribute): object {
  return omitUnset({
    name: attribute.name,
    type: attribute.type,
    key: attribute.key || undefined,
    foreign: attribute.foreign || undefined,
    unique: attribute.unique || undefined,
    optional: attribute.optional || undefined,
  });
}

function relationshipEntry({
  id,
  from,
  to,
  label,
  identifying,
  cardinality,
  bends,
}: Relationship): object {
  return omitUnset({
    id,
    from,
    to,
    label,
    identifying: identifying || undefined,
    cardinality: { from: cardinality.from, to: cardinality.to },
    bends: bends?.length ? bends.map(pointEntry) : undefined,
  });
}

function pointEntry(point: Point): Point {
  const { x, y } = roundPoint(point);
  return { x, y };
}
