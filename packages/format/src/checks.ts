// The checks of values that the readers of the kinds share, each failing with its path. Imported as
// `@gravionlabs/cartouche-format/checks`.

import { NODE_COLORS, type NodeColor, isNodeColor } from './color';
import { DiagramFormatError, DiagramVersionError, type DocumentPath, formatPath } from './errors';
import { type Point, roundPoint } from './point';
import { readYaml } from './read';

/**
 * The top mapping of a document of this kind and version, with its fields unchecked but for those
 * two. `label` names the kind in messages, e.g. `class diagram`.
 */
export function readDocument(
  text: string,
  kind: string,
  version: number,
  label: string,
  known: readonly string[],
): Record<string, unknown> {
  const file = mapping(readYaml(text), []);
  // Before the fields: a newer version may have fields that this reader does not know.
  if (file['kind'] !== kind) fail(['kind'], `must be "${kind}"`);
  const found = file['version'];
  if (found !== version) {
    if (typeof found === 'number' && Number.isInteger(found) && found > version) {
      throw new DiagramVersionError(
        `The ${label} has format version ${found}; this Cartouche reads up to version ${version}. Update Cartouche to open it.`,
        found,
      );
    }
    fail(['version'], `must be ${version}`);
  }
  // `$schema` is accepted, ignored and not written (ADR 0002, rule 13).
  checkFields(file, [...known, '$schema'], []);
  return file;
}

/**
 * Reads the `id` of an element, which no other element given to the same reader may have (ADR 0002,
 * rule 15).
 */
export function idReader(): (record: Record<string, unknown>, at: DocumentPath) => string {
  const ids = new Map<string, DocumentPath>();
  return (record, at) => {
    const path = [...at, 'id'];
    const result = required(record['id'], path);
    const first = ids.get(result);
    if (first) fail(path, `"${result}" is already the id of ${formatPath(first)}`);
    ids.set(result, at);
    return result;
  };
}

export function fail(path: DocumentPath, problem: string): never {
  const where = path.length > 0 ? formatPath(path) : 'The document';
  throw new DiagramFormatError(`${where} ${problem}`, path);
}

export function mapping(value: unknown, at: DocumentPath): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(at, 'must be a mapping');
  }
  return value as Record<string, unknown>;
}

/**
 * An unknown field is an error, so that saving never drops something silently. A later release may
 * have added it, which the message says (ADR 0014).
 */
export function checkFields(
  record: Record<string, unknown>,
  known: readonly string[],
  at: DocumentPath,
): void {
  const unknown = Object.keys(record).find((key) => !known.includes(key));
  if (unknown !== undefined) {
    fail([...at, unknown], 'is not a known field; a newer Cartouche may know it');
  }
}

/** A mapping with no other fields than the known ones. */
export function element(
  value: unknown,
  known: readonly string[],
  at: DocumentPath,
): Record<string, unknown> {
  const record = mapping(value, at);
  checkFields(record, known, at);
  return record;
}

/** An absent list is an empty one. */
export function list<T>(
  value: unknown,
  at: DocumentPath,
  read: (item: unknown, at: DocumentPath) => T,
): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(at, 'must be a list');
  return value.map((item, i) => read(item, [...at, i]));
}

export function required(value: unknown, at: DocumentPath): string {
  if (typeof value !== 'string' || value === '') fail(at, 'must be a text that is not empty');
  return value;
}

/** Empty text is the same as none. */
export function optional(value: unknown, at: DocumentPath): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') fail(at, 'must be text');
  return value === '' ? undefined : value;
}

export function member<T extends string>(
  value: unknown,
  allowed: readonly T[],
  at: DocumentPath,
): T {
  if (!(allowed as readonly unknown[]).includes(value)) {
    fail(at, `must be one of ${allowed.join(', ')}`);
  }
  return value as T;
}

export function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  at: DocumentPath,
): T | undefined {
  return value === undefined ? undefined : member(value, allowed, at);
}

/** `false` is the default and becomes unset. */
export function flag(value: unknown, at: DocumentPath): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') fail(at, 'must be true or false');
  return value === true ? true : undefined;
}

export function number(value: unknown, at: DocumentPath): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(at, 'must be a number');
  return value;
}

/** An optional position, in whole numbers. */
export function point(value: unknown, at: DocumentPath): Point | undefined {
  if (value === undefined) return undefined;
  const record = element(value, ['x', 'y'], at);
  return roundPoint({
    x: number(record['x'], [...at, 'x']),
    y: number(record['y'], [...at, 'y']),
  });
}

export function color(value: unknown, at: DocumentPath): NodeColor | undefined {
  if (value === undefined) return undefined;
  if (!isNodeColor(value)) fail(at, `must be one of ${NODE_COLORS.join(', ')} or a #rrggbb value`);
  return value;
}

/** The object without its `undefined` fields; empty lists and texts of required fields stay. */
export function compact<T extends object>(value: { [K in keyof T]: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
