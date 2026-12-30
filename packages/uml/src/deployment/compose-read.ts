// Reads a Docker Compose file into a deployment diagram. Such files hold passwords: only the fields
// named here are copied, and no notice or error has a piece of the text in it.

import { ids } from '@gravionlabs/cartouche-drawing/mermaid-source';
import {
  DiagramFormatError,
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
import {
  type Field,
  type Fields,
  fieldsOf,
  isMapping,
  Misplaced,
  networksOf,
  portsOf,
  textOf,
  volumesOf,
} from './compose-services';

/** Compose files as an importer of the kind. It reads the first of the files it gets. */
export const deploymentDiagramComposeImporter: Importer<DeploymentDiagram> = {
  id: 'compose',
  label: 'Docker Compose',
  filePatterns: ['*compose.yaml', '*compose.yml', '*compose.*.yaml', '*compose.*.yml'],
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
  networkMode: 'The "network_mode" of services is left out.',
  volumes: 'Paths of the host, tmpfs and anonymous volumes are left out.',
  expose: 'The "expose" settings of services are left out.',
  others: 'Other settings of services, such as environment and restart, are left out.',
  unusedNetworks: 'Networks that no service uses are left out.',
  unusedVolumes: 'Volumes that no service uses are left out.',
  unknown: 'Dependencies on services that are not in the file are left out.',
  self: 'Dependencies of a service on itself are left out.',
} as const;
type Left = keyof typeof NOTES;

/** The settings of a service that are shown, or have a note of their own. */
const KNOWN = [
  'image',
  'build',
  'depends_on',
  'networks',
  'volumes',
  'ports',
  'extends',
  'profiles',
  'deploy',
  'network_mode',
  'expose',
  'tmpfs',
];

interface Service {
  readonly name: string;
  readonly image: string | undefined;
  readonly built: boolean;
  /** Only services of the file, each once and never the service itself. */
  readonly needs: readonly string[];
  readonly networks: readonly string[];
  /** Named volumes only, each with its path in the container. */
  readonly volumes: readonly string[];
  readonly ports: readonly string[];
}

/**
 * The deployment diagram of a Compose file: a node for each service with its image in it, and a
 * communication path for each dependency. The description of a node names its networks, its named
 * volumes and its published ports.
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
  const usedNetworks = new Set<string>();
  const usedVolumes = new Set<string>();
  const read = [...all].map(([name, service]) => {
    if (name === '') throw new Misplaced('A service has no name.', service.path);
    const fields = fieldsOf(service, 'A service must be a mapping.');
    for (const key of ['extends', 'profiles', 'deploy', 'expose'] as const) {
      if (fields.has(key)) left.add(key);
    }
    if (fields.has('network_mode')) left.add('networkMode');
    if (fields.has('tmpfs')) left.add('volumes');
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
    const networks = networksOf(fields.get('networks'), left);
    for (const network of networks) usedNetworks.add(network);
    // A service that says nothing about networks is in the one called "default".
    if (!fields.has('networks') && !fields.has('network_mode')) usedNetworks.add('default');
    const volumes = volumesOf(fields.get('volumes'), usedVolumes, left);
    const ports = portsOf(fields.get('ports'), left);
    return { name, image, built, needs, networks, volumes, ports };
  });
  if (hasUnused(file.get('networks'), 'networks', usedNetworks)) left.add('unusedNetworks');
  if (hasUnused(file.get('volumes'), 'volumes', usedVolumes)) left.add('unusedVolumes');
  return read;
}

/**
 * Whether the networks or volumes of the file have one that no service uses. Only their names are
 * looked at, never their settings.
 */
function hasUnused(field: Field | undefined, key: string, used: ReadonlySet<string>): boolean {
  if (!field) return false;
  const entries = fieldsOf(field, `The "${key}" must be a mapping.`);
  for (const { value, path } of entries.values()) {
    if (value !== null && !isMapping(value)) {
      throw new Misplaced(`An entry of "${key}" must be a mapping or empty.`, path);
    }
  }
  return [...entries.keys()].some((name) => !used.has(name));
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

/** One line for each thing that is known about a service, in this order. */
function descriptionOf({ image, built, needs, networks, volumes, ports }: Service): string {
  const facts = [
    ['Depends on', needs],
    ['Networks', networks],
    ['Volumes', volumes],
    ['Ports', ports],
  ] as const;
  return [
    ...(built && !image ? ['Built from source.'] : []),
    ...facts.flatMap(([label, all]) => (all.length > 0 ? [`${label}: ${all.join(', ')}.`] : [])),
  ].join('\n');
}

function drawn(services: readonly Service[]): Pick<DeploymentDiagram, 'elements' | 'relations'> {
  const idFor = ids();
  // The names first, which are unique: no other id takes one of them.
  for (const { name } of services) idFor(name);

  const elements = services.flatMap((service): DeploymentElement[] => {
    const { name, image } = service;
    const description = descriptionOf(service);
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
