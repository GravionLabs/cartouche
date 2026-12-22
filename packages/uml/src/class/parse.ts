import {
  DIRECTIONS,
  type DocumentPath,
  NODE_COLORS,
  type NodeColor,
  type Point,
  SPACINGS,
  type Size,
  isNodeColor,
  roundPoint,
} from '@gravionlabs/cartouche-format';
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
} from '../read';
import { FIELDS } from './fields';
import {
  type Attribute,
  CLASS_DIAGRAM_KIND,
  CLASS_DIAGRAM_VERSION,
  type Class,
  type ClassDiagram,
  type Method,
  type Multiplicity,
  type Package,
  RELATION_KINDS,
  type Relation,
  VISIBILITIES,
} from './model';

/**
 * A class diagram from its text, all or nothing (ADR 0002, rule 12). References to packages and
 * classes are not checked here: a diagram with a dangling one can be opened and repaired.
 *
 * @throws DiagramFormatError with the path of the value in the document
 */
export function parseClassDiagram(text: string): ClassDiagram {
  const file = readDocument(
    text,
    CLASS_DIAGRAM_KIND,
    CLASS_DIAGRAM_VERSION,
    'class diagram',
    FIELDS.diagram,
  );
  const id = idReader();

  return compact<ClassDiagram>({
    kind: CLASS_DIAGRAM_KIND,
    version: CLASS_DIAGRAM_VERSION,
    name: required(file['name'], ['name']),
    description: optional(file['description'], ['description']),
    direction: oneOf(file['direction'], DIRECTIONS, ['direction']),
    spacing: oneOf(file['spacing'], SPACINGS, ['spacing']),
    packages: list(file['packages'], ['packages'], (item, at): Package => {
      const record = element(item, FIELDS.package, at);
      return compact<Package>({
        id: id(record, at),
        name: required(record['name'], [...at, 'name']),
        layer: optional(record['layer'], [...at, 'layer']),
        description: optional(record['description'], [...at, 'description']),
        position: point(record['position'], [...at, 'position']),
        size: size(record['size'], [...at, 'size']),
      });
    }),
    classes: list(file['classes'], ['classes'], (item, at): Class => {
      const record = element(item, FIELDS.class, at);
      const notes = list(record['notes'], [...at, 'notes'], required);
      const values = list(record['values'], [...at, 'values'], required);
      return compact<Class>({
        id: id(record, at),
        name: required(record['name'], [...at, 'name']),
        package: optional(record['package'], [...at, 'package']),
        stereotype: optional(record['stereotype'], [...at, 'stereotype']),
        abstract: flag(record['abstract'], [...at, 'abstract']),
        values: values.length > 0 ? values : undefined,
        attributes: list(record['attributes'], [...at, 'attributes'], attribute),
        methods: list(record['methods'], [...at, 'methods'], method),
        notes: notes.length > 0 ? notes : undefined,
        color: color(record['color'], [...at, 'color']),
        position: point(record['position'], [...at, 'position']),
      });
    }),
    relations: list(file['relations'], ['relations'], (item, at): Relation => {
      const record = element(item, FIELDS.relation, at);
      return compact<Relation>({
        id: id(record, at),
        kind: member(record['kind'], RELATION_KINDS, [...at, 'kind']),
        from: required(record['from'], [...at, 'from']),
        to: required(record['to'], [...at, 'to']),
        label: optional(record['label'], [...at, 'label']),
        multiplicity: multiplicity(record['multiplicity'], [...at, 'multiplicity']),
      });
    }),
  });
}

function attribute(item: unknown, at: DocumentPath): Attribute {
  const record = element(item, FIELDS.attribute, at);
  return {
    visibility: member(record['visibility'], VISIBILITIES, [...at, 'visibility']),
    name: required(record['name'], [...at, 'name']),
    type: optional(record['type'], [...at, 'type']) ?? '',
  };
}

function method(item: unknown, at: DocumentPath): Method {
  const record = element(item, FIELDS.method, at);
  return {
    visibility: member(record['visibility'], VISIBILITIES, [...at, 'visibility']),
    name: required(record['name'], [...at, 'name']),
    params: optional(record['params'], [...at, 'params']) ?? '',
    returns: optional(record['returns'], [...at, 'returns']) ?? '',
  };
}

function multiplicity(value: unknown, at: DocumentPath): Multiplicity | undefined {
  if (value === undefined) return undefined;
  const record = element(value, FIELDS.multiplicity, at);
  const result = compact<Multiplicity>({
    from: optional(record['from'], [...at, 'from']),
    to: optional(record['to'], [...at, 'to']),
  });
  return Object.keys(result).length > 0 ? result : undefined;
}

function point(value: unknown, at: DocumentPath): Point | undefined {
  if (value === undefined) return undefined;
  const record = element(value, FIELDS.point, at);
  return roundPoint({
    x: number(record['x'], [...at, 'x']),
    y: number(record['y'], [...at, 'y']),
  });
}

function size(value: unknown, at: DocumentPath): Size | undefined {
  if (value === undefined) return undefined;
  const record = element(value, FIELDS.size, at);
  const extent = (key: 'width' | 'height'): number => {
    const result = number(record[key], [...at, key]);
    if (result < 0) fail([...at, key], 'must not be negative');
    return Math.round(result) + 0;
  };
  return { width: extent('width'), height: extent('height') };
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
