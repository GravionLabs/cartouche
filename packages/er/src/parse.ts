import {
  DIRECTIONS,
  type DocumentPath,
  NODE_COLORS,
  type NodeColor,
  type Point,
  SPACINGS,
  isNodeColor,
  roundPoint,
  readAnnotations,
} from '@gravionlabs/cartouche-format';
import { FIELDS } from './fields';
import {
  type Attribute,
  CARDINALITIES,
  type Cardinalities,
  ER_DIAGRAM_KIND,
  ER_DIAGRAM_VERSION,
  type Entity,
  type ErDiagram,
  type Relationship,
} from './model';
import {
  compact,
  element,
  fail,
  flag,
  idReader,
  list,
  member,
  oneOf,
  optional,
  readDocument,
  required,
} from './read';

/**
 * An entity-relationship diagram from its text, YAML or JSON, all or nothing (ADR 0002, rule 12).
 * References to entities are not checked here: a diagram with a dangling one can be opened and
 * repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseErDiagram(text: string): ErDiagram {
  const file = readDocument(
    text,
    ER_DIAGRAM_KIND,
    ER_DIAGRAM_VERSION,
    'entity-relationship diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  return compact<ErDiagram>({
    kind: ER_DIAGRAM_KIND,
    version: ER_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    entities: list(file['entities'], ['entities'], (item, at): Entity => {
      const record = element(item, FIELDS.entity, at);
      return compact<Entity>({
        id: id(record, at),
        name: required(record['name'], [...at, 'name']),
        description: optional(record['description'], [...at, 'description']),
        attributes: list(record['attributes'], [...at, 'attributes'], attribute),
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
      });
    }),
    relationships: list(file['relationships'], ['relationships'], (item, at): Relationship => {
      const record = element(item, FIELDS.relationship, at);
      const bends = list(record['bends'], [...at, 'bends'], (bend, path) => point(bend, path)!);
      return compact<Relationship>({
        id: id(record, at),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        label: optional(record['label'], [...at, 'label']),
        identifying: flag(record['identifying'], [...at, 'identifying']),
        cardinality: cardinality(record['cardinality'], [...at, 'cardinality']),
        bends: bends.length > 0 ? bends : undefined,
      });
    }),
    annotations: readAnnotations(file['annotations'], id),
  });
}

function attribute(item: unknown, at: DocumentPath): Attribute {
  const record = element(item, FIELDS.attribute, at);
  return compact<Attribute>({
    name: required(record['name'], [...at, 'name']),
    type: optional(record['type'], [...at, 'type']) ?? '',
    key: flag(record['key'], [...at, 'key']),
    foreign: flag(record['foreign'], [...at, 'foreign']),
    unique: flag(record['unique'], [...at, 'unique']),
    optional: flag(record['optional'], [...at, 'optional']),
  });
}

function cardinality(value: unknown, at: DocumentPath): Cardinalities {
  const record = element(value, FIELDS.cardinality, at);
  return {
    from: member(record['from'], CARDINALITIES, [...at, 'from']),
    to: member(record['to'], CARDINALITIES, [...at, 'to']),
  };
}

function point(value: unknown, at: DocumentPath): Point | undefined {
  if (value === undefined) return undefined;
  const record = element(value, FIELDS.point, at);
  return roundPoint({
    x: number(record['x'], [...at, 'x']),
    y: number(record['y'], [...at, 'y']),
  });
}

function number(value: unknown, at: DocumentPath): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(at, 'must be a number');
  return value;
}

function color(value: unknown, at: DocumentPath): NodeColor | undefined {
  if (value === undefined) return undefined;
  if (!isNodeColor(value)) fail(at, `must be one of ${NODE_COLORS.join(', ')} or a #rrggbb value`);
  return value;
}
