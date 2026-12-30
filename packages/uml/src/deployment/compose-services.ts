// The networks, volumes and ports of a service of a Compose file as text, and the reading of fields
// that all of the reader needs. Values in, text out. No error has a piece of the file in it.

import type { DocumentPath } from '@gravionlabs/cartouche-format';

/** A value and where it stands, which for a merged one is not where it is used. */
export interface Field {
  readonly value: unknown;
  readonly path: DocumentPath;
}
export type Fields = ReadonlyMap<string, Field>;

/** A value of the wrong type. Its place is only searched for once it is known to be needed. */
export class Misplaced extends Error {
  constructor(
    message: string,
    readonly path: DocumentPath,
  ) {
    super(message);
  }
}

/** What these readers leave out. */
export type ServiceLeft = 'volumes' | 'others';
interface LeftOut {
  add(left: ServiceLeft): void;
}

/**
 * The fields of a mapping with those that its merge key (`<<`) takes from others: its own come
 * first and win, then the first of the merged mappings that has a field.
 */
export function fieldsOf({ value, path }: Field, problem: string): Fields {
  if (!isMapping(value)) throw new Misplaced(problem, path);
  const fields = new Map<string, Field>();
  for (const [key, own] of Object.entries(value)) {
    if (key !== '<<') fields.set(key, { value: own, path: [...path, key] });
  }
  if (!Object.hasOwn(value, '<<')) return fields;

  const merged = value['<<'];
  const at = [...path, '<<'];
  const sources: Field[] = Array.isArray(merged)
    ? merged.map((item: unknown, i) => ({ value: item, path: [...at, i] }))
    : [{ value: merged, path: at }];
  for (const source of sources) {
    const others = fieldsOf(source, 'A merge key takes a mapping or a list of mappings.');
    for (const [key, field] of others) if (!fields.has(key)) fields.set(key, field);
  }
  return fields;
}

export function textOf(field: Field | undefined, problem: string): string | undefined {
  if (!field || typeof field.value === 'string') return field?.value as string | undefined;
  throw new Misplaced(problem, field.path);
}

export function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function itemsOf({ value, path }: Field, problem: string): Field[] {
  if (!Array.isArray(value)) throw new Misplaced(problem, path);
  return value.map((item: unknown, i) => ({ value: item, path: [...path, i] }));
}

/** The names of the networks of a service, each once: a list of them, or a mapping. */
export function networksOf(field: Field | undefined, left: LeftOut): string[] {
  if (!field) return [];
  if (Array.isArray(field.value)) {
    const problem = 'An entry of a "networks" list must be text.';
    const names = itemsOf(field, problem).map((item) => textOf(item, problem)!);
    return [...new Set(names)].filter(Boolean);
  }
  const entries = fieldsOf(field, 'The "networks" of a service must be a list or a mapping.');
  for (const entry of entries.values()) {
    if (entry.value === null) continue;
    const settings = fieldsOf(entry, 'An entry of a "networks" mapping must be a mapping.');
    if (settings.size > 0) left.add('others');
  }
  return [...entries.keys()].filter(Boolean);
}

interface Mount {
  readonly source: string;
  readonly target: string;
}

/**
 * The named volumes of a service as `name → path in the container`, each once. Their names are
 * added to `used`. Nothing of a path of the host is returned.
 */
export function volumesOf(field: Field | undefined, used: Set<string>, left: LeftOut): string[] {
  if (!field) return [];
  const lines = itemsOf(field, 'The "volumes" of a service must be a list.').flatMap((item) => {
    const mount = typeof item.value === 'string' ? shortMount(item.value) : longMount(item, left);
    if (mount) used.add(mount.source);
    if (mount?.target) return [`${mount.source} → ${mount.target}`];
    left.add('volumes');
    return [];
  });
  return [...new Set(lines)];
}

/** `source:target:mode`. Without a colon it is the path of an anonymous volume. */
function shortMount(text: string): Mount | undefined {
  // A drive letter is followed by a colon too: `C:\data` is a path of the host.
  if (isDrive(text)) return undefined;
  // The colons of `${NAME:-default}` separate nothing, nor does that of a drive in the container.
  const parts = text.match(/(?:^|:)(?:[a-z]:(?=[\\/]))?(?:\$\{[^}]*\}|[^:])*/gi) ?? [];
  const [source = '', target] = parts.map((part, i) => (i === 0 ? part : part.slice(1)));
  return target !== undefined && isName(source) ? { source, target } : undefined;
}

function longMount(item: Field, left: LeftOut): Mount | undefined {
  const fields = fieldsOf(item, 'An entry of a "volumes" list must be text or a mapping.');
  const [type, source, target] = ['type', 'source', 'target'].map((key) =>
    textOf(fields.get(key), `The "${key}" of a volume must be text.`),
  );
  if (type !== 'volume' || !source || !isName(source)) return undefined;
  if (fields.size > 3) left.add('others');
  return { source, target: target ?? '' };
}

/** Whether the source of a mount names a volume and is no path of the host. */
function isName(source: string): boolean {
  return /^[^/\\.~$][^$]*$/.test(source) && !isDrive(source);
}

/** As Compose does, one letter before a colon is taken for a drive. */
function isDrive(text: string): boolean {
  return /^[a-z]:/i.test(text);
}

/** The published ports of a service, each once: as written, or `published:target/protocol`. */
export function portsOf(field: Field | undefined, left: LeftOut): string[] {
  if (!field) return [];
  const ports = itemsOf(field, 'The "ports" of a service must be a list.').map((item) => {
    if (typeof item.value === 'string' || Number.isInteger(item.value)) return String(item.value);
    const fields = fieldsOf(item, 'A port must be text, a whole number or a mapping.');
    const target = portOf(fields.get('target'), 'target');
    if (!target) throw new Misplaced('A port has no "target".', item.path);
    const published = portOf(fields.get('published'), 'published');
    const protocol = textOf(fields.get('protocol'), 'The "protocol" of a port must be text.');
    const known = ['target', 'published', 'protocol'];
    if ([...fields.keys()].some((key) => !known.includes(key))) left.add('others');
    return `${published ? `${published}:` : ''}${target}${protocol ? `/${protocol}` : ''}`;
  });
  return [...new Set(ports)].filter(Boolean);
}

function portOf(field: Field | undefined, key: string): string {
  if (!field) return '';
  if (typeof field.value === 'string' || Number.isInteger(field.value)) return String(field.value);
  throw new Misplaced(`The "${key}" of a port must be text or a whole number.`, field.path);
}
