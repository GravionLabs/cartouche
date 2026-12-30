// Reads a Docker Compose file into a deployment diagram. Such files hold passwords: only the fields
// named here are copied, and no notice or error has a piece of the text in it.

import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  DiagramFormatError,
  type DocumentPath,
  type Imported,
  type Importer,
  locatePath,
  readYaml,
  type SourceRange,
} from '@gravionlabs/cartouche-format';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentRelation,
} from './model';

/** Compose files as an importer of the kind. It reads the first of the files it gets. */
export const deploymentDiagramComposeImporter: Importer<DeploymentDiagram> = {
  id: 'compose',
  label: 'Docker Compose',
  filePatterns: ['*compose.yaml', '*compose.yml'],
  accepts: ([file]) => !isDiagram(file?.content ?? ''),
  import([file]) {
    if (!file) throw new DiagramFormatError('There is no file to read.');
    return readDeploymentDiagramCompose(file.content, { name: file.name.replace(/\.[^.]*$/, '') });
  },
};

/** A text that cannot be read is none, so that the error comes from the reader here. */
function isDiagram(text: string): boolean {
  try {
    const value = readYaml(text);
    return isMapping(value) && Object.hasOwn(value, 'kind');
  } catch (error) {
    if (error instanceof DiagramFormatError) return false;
    throw error;
  }
}

/** What is left out, in the order the notes are given. */
const NOTES = {
  include: 'Files that "include" names are not read: only this file is.',
  extends: 'What "extends" adds to a service is left out: only this file is read.',
  profiles: 'Profiles are left out: the services of all of them are shown.',
  deploy: 'The "deploy" settings of services are left out.',
  others: 'Other settings of services, such as ports, networks and volumes, are left out.',
  unknown: 'Dependencies on services that are not in the file are left out.',
  self: 'Dependencies of a service on itself are left out.',
} as const;
type Left = keyof typeof NOTES;

/** The settings of a service that are shown, or have a note of their own. */
const KNOWN = ['image', 'build', 'depends_on', 'extends', 'profiles', 'deploy'];

/** A value and where it stands, which for a merged one is not where it is used. */
interface Field {
  readonly value: unknown;
  readonly path: DocumentPath;
}
type Fields = ReadonlyMap<string, Field>;

interface Service {
  readonly name: string;
  readonly image: string | undefined;
  readonly built: boolean;
  /** Only services of the file, each once and never the service itself. */
  readonly needs: readonly string[];
}

/**
 * The deployment diagram of a Compose file: a node for each service with its image in it, and a
 * communication path for each dependency.
 *
 * @param options.name the name of the diagram when the file has none
 * @throws DiagramFormatError with a range in the text, and without a piece of it in the message
 */
export function readDeploymentDiagramCompose(
  text: string,
  options: { readonly name: string },
): Imported<DeploymentDiagram> {
  const left = new Set<Left>();
  try {
    const file = fieldsOf({ value: valueOf(text), path: [] }, 'The file must be a mapping.');
    if (file.has('include')) left.add('include');
    const services = servicesOf(file, left);
    const model: DeploymentDiagram = {
      kind: DEPLOYMENT_DIAGRAM_KIND,
      version: DEPLOYMENT_DIAGRAM_VERSION,
      name: textOf(file.get('name'), 'The name of the project must be text.') || options.name,
      ...drawn(services),
    };
    const notes = (Object.keys(NOTES) as Left[]).filter((key) => left.has(key));
    return { model, notes: notes.map((key) => NOTES[key]) };
  } catch (error) {
    if (!(error instanceof Misplaced)) throw error;
    throw new DiagramFormatError(error.message, [], locatePath(text, error.path) ?? START);
  }
}

/** For an error of the file as a whole, such as its size. */
const START: SourceRange = { line: 1, column: 1, endLine: 1, endColumn: 1 };

/** A value of the wrong type. Its place is only searched for once it is known to be needed. */
class Misplaced extends Error {
  constructor(
    message: string,
    readonly path: DocumentPath,
  ) {
    super(message);
  }
}

/** The messages of `readYaml` can hold a piece of the text; here one sentence stands for all. */
function valueOf(text: string): unknown {
  try {
    return readYaml(text);
  } catch (error) {
    if (!(error instanceof DiagramFormatError)) throw error;
    throw new DiagramFormatError(
      'The file cannot be read as YAML: its syntax is wrong, a key is repeated, an alias or a tag is unknown, or it is too large, too deep or has too many aliases.',
      [],
      error.range ?? START,
    );
  }
}

function servicesOf(file: Fields, left: Set<Left>): Service[] {
  const services = file.get('services');
  if (!services) throw new Misplaced('The file has no "services".', []);
  const all = fieldsOf(services, 'The "services" must be a mapping.');
  return [...all].map(([name, service]) => {
    if (name === '') throw new Misplaced('A service has no name.', service.path);
    const fields = fieldsOf(service, 'A service must be a mapping.');
    for (const key of ['extends', 'profiles', 'deploy'] as const) {
      if (fields.has(key)) left.add(key);
    }
    if ([...fields.keys()].some((key) => !KNOWN.includes(key))) left.add('others');

    const image = textOf(fields.get('image'), 'The "image" of a service must be text.');
    const built = fields.has('build');
    // Only a service without an image says that it is built.
    if (image && built) left.add('others');
    const needs = dependenciesOf(fields.get('depends_on'), left).filter((need) => {
      if (need !== name && all.has(need)) return true;
      left.add(need === name ? 'self' : 'unknown');
      return false;
    });
    return { name, image, built, needs };
  });
}

/** The names in a `depends_on`, each once: a list of them, or a mapping with conditions. */
function dependenciesOf(field: Field | undefined, left: Set<Left>): string[] {
  if (!field) return [];
  const { value, path } = field;
  if (Array.isArray(value)) {
    const names = value.map((item: unknown, i) => {
      if (typeof item === 'string') return item;
      throw new Misplaced('An entry of a "depends_on" list must be text.', [...path, i]);
    });
    return [...new Set(names)];
  }
  const entries = fieldsOf(field, 'A "depends_on" must be a list or a mapping.');
  for (const entry of entries.values()) {
    const settings = fieldsOf(entry, 'An entry of a "depends_on" mapping must be a mapping.');
    if (settings.size > 0) left.add('others');
  }
  return [...entries.keys()];
}

function drawn(services: readonly Service[]): Pick<DeploymentDiagram, 'elements' | 'relations'> {
  const idFor = ids();
  // The names first, which are unique: no other id takes one of them.
  for (const { name } of services) idFor(name);

  const elements = services.flatMap(({ name, image, built, needs }): DeploymentElement[] => {
    const description = [
      ...(built && !image ? ['Built from source.'] : []),
      ...(needs.length > 0 ? [`Depends on: ${needs.join(', ')}.`] : []),
    ].join(' ');
    const node: DeploymentElement = {
      id: name,
      type: 'node',
      name,
      stereotype: 'container',
      ...(description && { description }),
    };
    if (!image) return [node];
    return [node, { id: idFor(`image:${name}`), type: 'artifact', name: image, parent: name }];
  });

  const relations: DeploymentRelation[] = [];
  const connected = new Set<string>();
  for (const { name, needs } of services) {
    for (const need of needs) {
      // A path has no direction: two services that need each other get one.
      if (connected.has(JSON.stringify([need, name]))) continue;
      connected.add(JSON.stringify([name, need]));
      const id = idFor(`path:${name}:${need}`);
      relations.push({ id, kind: 'communication-path', from: name, to: need });
    }
  }
  return { elements, relations };
}

/**
 * The fields of a mapping with those that its merge key (`<<`) takes from others: its own come
 * first and win, then the first of the merged mappings that has a field.
 */
function fieldsOf({ value, path }: Field, problem: string): Fields {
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

function textOf(field: Field | undefined, problem: string): string | undefined {
  if (!field || typeof field.value === 'string') return field?.value as string | undefined;
  throw new Misplaced(problem, field.path);
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
