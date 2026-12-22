import {
  DIRECTIONS,
  DiagramFormatError,
  DiagramVersionError,
  type DocumentPath,
  NODE_COLORS,
  type NodeColor,
  type Point,
  SPACINGS,
  type Size,
  formatPath,
  isNodeColor,
  readYaml,
  roundPoint,
} from '@gravionlabs/cartouche-format';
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
  const value = readYaml(text);
  const file = mapping(value, []);
  // Before the fields: a newer version may have fields that this reader does not know.
  if (file['kind'] !== CLASS_DIAGRAM_KIND) {
    fail(['kind'], `must be "${CLASS_DIAGRAM_KIND}"`);
  }
  checkVersion(file['version']);
  // `$schema` is accepted, ignored and not written (ADR 0002, rule 13).
  checkFields(file, [...FIELDS.diagram, '$schema'], []);

  const ids = new Map<string, DocumentPath>();
  /** The id of an element, which no other element of the document may have. */
  const id = (record: Record<string, unknown>, at: DocumentPath): string => {
    const path = [...at, 'id'];
    const result = required(record['id'], path);
    const first = ids.get(result);
    if (first) fail(path, `"${result}" is already the id of ${formatPath(first)}`);
    ids.set(result, at);
    return result;
  };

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
      return compact<Class>({
        id: id(record, at),
        name: required(record['name'], [...at, 'name']),
        package: optional(record['package'], [...at, 'package']),
        stereotype: optional(record['stereotype'], [...at, 'stereotype']),
        abstract: flag(record['abstract'], [...at, 'abstract']),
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

function checkVersion(version: unknown): void {
  if (version === CLASS_DIAGRAM_VERSION) return;
  if (typeof version === 'number' && Number.isInteger(version) && version > CLASS_DIAGRAM_VERSION) {
    throw new DiagramVersionError(
      `The class diagram has format version ${version}; this Cartouche reads up to version ${CLASS_DIAGRAM_VERSION}. Update Cartouche to open it.`,
      version,
    );
  }
  fail(['version'], `must be ${CLASS_DIAGRAM_VERSION}`);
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

function fail(path: DocumentPath, problem: string): never {
  const where = path.length > 0 ? formatPath(path) : 'The document';
  throw new DiagramFormatError(`${where} ${problem}`, path);
}

function mapping(value: unknown, at: DocumentPath): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(at, 'must be a mapping');
  }
  return value as Record<string, unknown>;
}

/** An unknown field is an error, so that saving never drops something silently. */
function checkFields(
  record: Record<string, unknown>,
  known: readonly string[],
  at: DocumentPath,
): void {
  const unknown = Object.keys(record).find((key) => !known.includes(key));
  if (unknown !== undefined) fail([...at, unknown], 'is not a known field');
}

function element(
  value: unknown,
  known: readonly string[],
  at: DocumentPath,
): Record<string, unknown> {
  const record = mapping(value, at);
  checkFields(record, known, at);
  return record;
}

/** An absent list is an empty one. */
function list<T>(value: unknown, at: DocumentPath, read: (item: unknown, at: DocumentPath) => T) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(at, 'must be a list');
  return value.map((item, i) => read(item, [...at, i]));
}

function required(value: unknown, at: DocumentPath): string {
  if (typeof value !== 'string' || value === '') fail(at, 'must be a text that is not empty');
  return value;
}

/** Empty text is the same as none. */
function optional(value: unknown, at: DocumentPath): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') fail(at, 'must be text');
  return value === '' ? undefined : value;
}

function member<T extends string>(value: unknown, allowed: readonly T[], at: DocumentPath): T {
  if (!(allowed as readonly unknown[]).includes(value)) {
    fail(at, `must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  at: DocumentPath,
): T | undefined {
  return value === undefined ? undefined : member(value, allowed, at);
}

/** `false` is the default and becomes unset. */
function flag(value: unknown, at: DocumentPath): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') fail(at, 'must be true or false');
  return value === true ? true : undefined;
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

/** The object without its `undefined` fields; empty lists and texts of required fields stay. */
function compact<T extends object>(value: { [K in keyof T]: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
