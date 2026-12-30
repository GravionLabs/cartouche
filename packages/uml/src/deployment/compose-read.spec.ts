import { DiagramFormatError } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { deploymentDiagramComposeImporter, readDeploymentDiagramCompose } from './compose-read';
import { deploymentDiagramKind } from './kind';
import { serializeDeploymentDiagram } from './serialize';
import { validateDeploymentDiagram } from './validate';

const read = (text: string) => readDeploymentDiagramCompose(text, { name: 'compose' });
const servicesOf = (text: string) =>
  read(text).model.elements.filter(({ type }) => type === 'node');
const pathsOf = (text: string) => read(text).model.relations.map(({ from, to }) => [from, to]);

function refusal(text: string): DiagramFormatError {
  try {
    read(text);
  } catch (error) {
    if (error instanceof DiagramFormatError) return error;
    throw error;
  }
  throw new Error('It was read');
}

const NOTE = {
  include: 'Files that "include" names are not read: only this file is.',
  extends: 'What "extends" adds to a service is left out: only this file is read.',
  profiles: 'Profiles are left out: the services of all of them are shown.',
  deploy: 'The "deploy" settings of services are left out.',
  others: 'Other settings of services, such as ports, networks and volumes, are left out.',
  unknown: 'Dependencies on services that are not in the file are left out.',
  self: 'Dependencies of a service on itself are left out.',
};

describe('readDeploymentDiagramCompose', () => {
  it('reads services with their images and dependencies', () => {
    const { model, notes } = read(`name: shop
services:
  web:
    image: nginx:\${TAG:-latest}
    depends_on: [api, cache]
  api:
    build: .
    depends_on:
      cache: {}
  cache:
    image: redis
`);

    expect(model).toEqual({
      kind: 'deployment-diagram',
      version: 1,
      name: 'shop',
      elements: [
        {
          id: 'web',
          type: 'node',
          name: 'web',
          stereotype: 'container',
          description: 'Depends on: api, cache.',
        },
        { id: 'image:web', type: 'artifact', name: 'nginx:${TAG:-latest}', parent: 'web' },
        {
          id: 'api',
          type: 'node',
          name: 'api',
          stereotype: 'container',
          description: 'Built from source. Depends on: cache.',
        },
        { id: 'cache', type: 'node', name: 'cache', stereotype: 'container' },
        { id: 'image:cache', type: 'artifact', name: 'redis', parent: 'cache' },
      ],
      relations: [
        { id: 'path:web:api', kind: 'communication-path', from: 'web', to: 'api' },
        { id: 'path:web:cache', kind: 'communication-path', from: 'web', to: 'cache' },
        { id: 'path:api:cache', kind: 'communication-path', from: 'api', to: 'cache' },
      ],
    });
    expect(notes).toEqual([]);
    expect(validateDeploymentDiagram(model)).toEqual([]);
  });

  it('shows the image of a service that has a build too, and says that something is left out', () => {
    const { model, notes } = read('services: {web: {build: ., image: shop}}');

    expect(model.elements).toEqual([
      { id: 'web', type: 'node', name: 'web', stereotype: 'container' },
      { id: 'image:web', type: 'artifact', name: 'shop', parent: 'web' },
    ]);
    expect(notes).toEqual([NOTE.others]);
  });

  it('takes the name of the file for a project without one', () => {
    expect(read('services: {}').model).toMatchObject({ name: 'compose', elements: [] });
    expect(read('name: ""\nservices: {}').model.name).toBe('compose');
  });

  it('draws one path between two services that need each other', () => {
    const text = 'services:\n  a: {depends_on: [b, b]}\n  b: {depends_on: [a]}\n';

    expect(pathsOf(text)).toEqual([['a', 'b']]);
    expect(servicesOf(text).map(({ description }) => description)).toEqual([
      'Depends on: b.',
      'Depends on: a.',
    ]);
    expect(validateDeploymentDiagram(read(text).model)).toEqual([]);
  });

  it('leaves out dependencies on the service itself and on unknown ones', () => {
    const { model, notes } = read('services: {a: {depends_on: [a, gone, toString]}}');

    expect(model.relations).toEqual([]);
    expect(model.elements[0]).not.toHaveProperty('description');
    expect(notes).toEqual([NOTE.unknown, NOTE.self]);
  });

  it('gives the same bytes again, and keeps the ids when a service is added', () => {
    const text = 'services:\n  a: {image: x, depends_on: [b]}\n  b: {image: x}\n';
    const more = text.replace('services:\n', 'services:\n  new: {image: x, depends_on: [b, a]}\n');
    const idsOf = (source: string) => {
      const { elements, relations } = read(source).model;
      return [...elements, ...relations].map(({ id }) => id);
    };

    expect(serializeDeploymentDiagram(read(text).model)).toBe(
      serializeDeploymentDiagram(read(text).model),
    );
    expect(idsOf(text)).toEqual(['a', 'image:a', 'b', 'image:b', 'path:a:b']);
    expect(idsOf(more)).toEqual(expect.arrayContaining(idsOf(text)));
  });

  it('gives every element an id of its own, also for names that Compose does not allow', () => {
    const { model } = read('services: {a: {image: x}, "image:a": {image: y}}');

    expect(model.elements.map(({ id }) => id)).toEqual([
      'a',
      'image:a-2',
      'image:a',
      'image:image:a',
    ]);
  });
});

describe('merge keys of a Compose file', () => {
  it('are resolved for one mapping and for a list, and keys of the service win', () => {
    const text = `x-one: &one
  image: one
  depends_on: [db]
x-two: &two
  <<: *one
  image: two
  build: .
services:
  web:
    <<: *one
    image: own
  api:
    <<: [*two, *one]
  db: {}
`;

    const { model } = read(text);

    expect(model.elements.map(({ name }) => name)).toEqual(['web', 'own', 'api', 'two', 'db']);
    expect(pathsOf(text)).toEqual([
      ['web', 'db'],
      ['api', 'db'],
    ]);
  });

  it('are resolved in "services" and in "depends_on"', () => {
    const text = `x-services: &services
  db: {image: postgres}
x-needs: &needs
  db: {condition: service_healthy}
services:
  <<: *services
  web:
    depends_on:
      <<: *needs
`;

    expect(pathsOf(text)).toEqual([['web', 'db']]);
  });
});

describe('the notices of a Compose file', () => {
  it.each([
    ['include', 'include: [other.yaml]\nservices: {a: {}}'],
    ['extends', 'services: {a: {extends: {service: b}}}'],
    ['profiles', 'services: {a: {profiles: [debug]}}'],
    ['deploy', 'services: {a: {deploy: {replicas: 2}}}'],
    ['others', 'services: {a: {ports: ["80:80"]}}'],
    ['others', 'services: {a: {depends_on: {b: {condition: service_healthy}}}, b: {}}'],
  ] as const)('name what is left out: %s in %s', (key, text) => {
    expect(read(text).notes).toEqual([NOTE[key]]);
  });
});

describe('the errors of a Compose file', () => {
  it.each([
    ['broken YAML', 'services:\n  a: [\n', 'The file cannot be read as YAML', 3, 1],
    ['a key twice', 'services:\n  a: {}\n  a: {}\n', 'The file cannot be read as YAML', 3, 3],
    ['an unknown alias', 'services:\n  a: *b\n', 'The file cannot be read as YAML', 2, 6],
    ['an empty file', '', 'The file must be a mapping.', 1, 1],
    ['a list', '- a\n', 'The file must be a mapping.', 1, 1],
    ['no services', 'name: x\n', 'The file has no "services".', 1, 1],
    ['services of a wrong type', 'services: 5\n', 'The "services" must be a mapping.', 1, 11],
    ['a service of a wrong type', 'services:\n  a: 5\n', 'A service must be a mapping.', 2, 6],
    ['a service without a name', 'services:\n  "": {}\n', 'A service has no name.', 2, 7],
    [
      'an image of a wrong type',
      'services:\n  a:\n    image: 5\n',
      'The "image" of a service must be text.',
      3,
      12,
    ],
    [
      'a depends_on of a wrong type',
      'services:\n  a:\n    depends_on: b\n',
      'A "depends_on" must be a list or a mapping.',
      3,
      17,
    ],
    [
      'an entry of a depends_on list of a wrong type',
      'services:\n  a:\n    depends_on: [b, 5]\n',
      'An entry of a "depends_on" list must be text.',
      3,
      21,
    ],
    [
      'an entry of a depends_on mapping of a wrong type',
      'services:\n  a:\n    depends_on: {b: 5}\n',
      'An entry of a "depends_on" mapping must be a mapping.',
      3,
      21,
    ],
    [
      'a merge key of a wrong type',
      'services:\n  a:\n    <<: 5\n',
      'A merge key takes a mapping or a list of mappings.',
      3,
      9,
    ],
    [
      'a wrong value that is merged',
      'services:\n  a:\n    <<:\n      depends_on: 5\n',
      'A "depends_on" must be a list or a mapping.',
      4,
      19,
    ],
  ])('have line and column: %s', (_what, text, message, line, column) => {
    const error = refusal(text);

    expect(error.message.startsWith(message)).toBe(true);
    expect(error.range).toMatchObject({ line, column });
  });

  it('have a place also where a limit of the reader is met', () => {
    const uses = `x: &a 1\ny: [${'*a, '.repeat(100)}]\n`;

    expect(refusal(uses).range).toMatchObject({ line: 1, column: 1 });
  });
});

describe('the secrets of a Compose file', () => {
  const MARKER = 'hunter2';

  it('are in neither the diagram nor a notice', () => {
    const { model, notes } = read(`name: shop
x-extra: ${MARKER}
secrets: {key: {environment: ${MARKER}}}
configs: {conf: {content: ${MARKER}}}
include: [${MARKER}]
services:
  web:
    image: nginx
    environment: {PASSWORD: ${MARKER}, ${MARKER}: 1}
    env_file: ${MARKER}
    secrets: [${MARKER}]
    configs: [${MARKER}]
    command: run --password ${MARKER}
    labels: ["${MARKER}=${MARKER}"]
    build: {context: ., args: {TOKEN: ${MARKER}}}
    deploy: {labels: [${MARKER}]}
    profiles: [${MARKER}]
    extends: {file: ${MARKER}, service: ${MARKER}}
    ${MARKER}: ${MARKER}
    depends_on: {${MARKER}: {condition: ${MARKER}}}
  api:
    build: https://user:${MARKER}@example.com/api.git
    environment: [PASSWORD=${MARKER}]
`);

    expect(JSON.stringify([model, notes])).not.toContain(MARKER);
    expect(model.elements.map(({ name }) => name)).toEqual(['web', 'nginx', 'api']);
  });

  it.each([
    ['an unclosed string', `services:\n  a:\n    command: "${MARKER}\n`],
    ['text after a string', `services:\n  a:\n    command: "x" ${MARKER}\n`],
    ['a wrong indent', `services:\n  a:\n    command: x\n   ${MARKER}: y\n`],
    ['a line without a colon', `services:\n  a:\n    environment:\n      A: 1\n      ${MARKER}\n`],
    ['an unclosed list', `services:\n  a:\n    labels: [${MARKER}\n`],
    ['a key twice', `services:\n  a:\n    environment: {${MARKER}: 1, ${MARKER}: 2}\n`],
    ['an alias without an anchor', `services:\n  a:\n    command: *${MARKER}\n`],
    ['an unknown tag', `services:\n  a:\n    command: !${MARKER} x\n`],
    ['an unknown escape', `services:\n  a:\n    command: "\\q${MARKER}"\n`],
    ['a wrong directive', `%${MARKER} x\n---\nservices: {}\n`],
    ['another version', `%YAML 1.1\n---\nservices: {a: {command: ${MARKER}}}\n`],
    ['a second document', `services: {}\n---\n${MARKER}: 1\n`],
    ['a mapping as a key', `services:\n  a:\n    ? {${MARKER}: 1}\n    : 1\n`],
    ['no mapping', MARKER],
    ['services that are text', `services: ${MARKER}\n`],
    ['a service that is text', `services: {a: ${MARKER}}\n`],
    ['a depends_on that is text', `services: {a: {depends_on: ${MARKER}}}\n`],
    ['an entry that is a mapping', `services: {a: {depends_on: [{${MARKER}: 1}]}}\n`],
    ['a condition that is text', `services: {a: {depends_on: {b: ${MARKER}}}}\n`],
    ['an image that is a list', `services: {a: {image: [${MARKER}]}}\n`],
    ['a name that is a list', `name: [${MARKER}]\nservices: {}\n`],
    ['a merge key that is text', `services: {a: {<<: ${MARKER}}}\n`],
  ])('are in no error: %s', (_what, text) => {
    const error = refusal(text);

    expect(`${error.message} ${error.stack} ${error.path.join()}`).not.toContain(MARKER);
    expect(error.cause).toBeUndefined();
    expect(error.range).toBeDefined();
  });
});

describe('the importer of Compose files', () => {
  const accepts = (content: string) =>
    deploymentDiagramComposeImporter.accepts!([{ name: 'compose.yaml', content }]);

  it('is one of the kind, for the names of Compose files', () => {
    expect(deploymentDiagramKind.importers).toMatchObject([
      { id: 'compose', filePatterns: ['*compose.yaml', '*compose.yml'] },
    ]);
  });

  it.each([
    ['kind: deployment-diagram\n', false],
    ['kind:\nservices: {}\n', false],
    ['services: {}\n', true],
    ['x: &x {kind: a}\n<<: *x\n', true],
    ['- kind\n', true],
    ['', true],
    ['kind: "broken\n', true],
  ])('tells a diagram by its field "kind": %j', (content, accepted) => {
    expect(accepts(content)).toBe(accepted);
  });

  it('names the diagram after the file', async () => {
    const files = [{ name: 'docker-compose.yml', content: 'services: {}' }];

    expect((await deploymentDiagramComposeImporter.import(files)).model.name).toBe(
      'docker-compose',
    );
  });
});
