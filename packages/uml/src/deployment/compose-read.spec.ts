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
  networkMode: 'The "network_mode" of services is left out.',
  volumes: 'Paths of the host, tmpfs and anonymous volumes are left out.',
  expose: 'The "expose" settings of services are left out.',
  others: 'Other settings of services, such as environment and restart, are left out.',
  unusedNetworks: 'Networks that no service uses are left out.',
  unusedVolumes: 'Volumes that no service uses are left out.',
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
          description: 'Built from source.\nDepends on: cache.',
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

const descriptionOf = (service: string) =>
  servicesOf(`services:\n  a: ${service}\n`)[0]?.description;

describe('the description of a service of a Compose file', () => {
  it('has a line for each fact, in a fixed order', () => {
    const { model, notes } = read(`services:
  db: {}
  a:
    ports: ["8080:80"]
    volumes: ["data:/var/lib/postgresql/data"]
    networks: [front, back]
    depends_on: [db]
    build: .
networks: {front: {driver: bridge}, back: }
volumes: {data: {}}
`);

    expect(model.elements[1]?.description).toBe(
      'Built from source.\nDepends on: db.\nNetworks: front, back.\n' +
        'Volumes: data → /var/lib/postgresql/data.\nPorts: 8080:80.',
    );
    expect(model.elements[0]).not.toHaveProperty('description');
    expect(notes).toEqual([]);
    expect(validateDeploymentDiagram(model)).toEqual([]);
  });

  it.each([
    ['{networks: [front, back, front]}', 'Networks: front, back.'],
    ['{networks: {front: , back: {}}}', 'Networks: front, back.'],
    ['{networks: []}', undefined],
    ['{volumes: ["data:/data:ro", "data:/data"]}', 'Volumes: data → /data.'],
    ['{volumes: ["data:${DIR:-/data}:z"]}', 'Volumes: data → ${DIR:-/data}.'],
    ["{volumes: ['data:C:\\app']}", 'Volumes: data → C:\\app.'],
    ['{volumes: [{type: volume, source: data, target: /data}]}', 'Volumes: data → /data.'],
    ['{volumes: []}', undefined],
    ['{ports: ["8080:80", "8080:80"]}', 'Ports: 8080:80.'],
    ['{ports: [3000, "6060:60/udp"]}', 'Ports: 3000, 6060:60/udp.'],
    [
      '{ports: ["${PORT:-80}:80", "127.0.0.1:1-2:1-2"]}',
      'Ports: ${PORT:-80}:80, 127.0.0.1:1-2:1-2.',
    ],
    ['{ports: [{target: 80, published: "8080", protocol: tcp}]}', 'Ports: 8080:80/tcp.'],
    ['{ports: [{target: 80, published: 8080}, {target: 443}]}', 'Ports: 8080:80, 443.'],
    ['{ports: []}', undefined],
  ])('reads %s', (service, description) => {
    expect(descriptionOf(service)).toBe(description);
  });

  it.each([
    './secret:/a',
    '../secret:/a',
    '/srv/secret:/a',
    '~/secret:/a',
    '.secret:/a',
    '\\\\host\\secret:/a',
    'C:\\secret',
    'C:\\secret:/a',
    'c:/secret:/a',
    'C:secret:/a',
    '${SECRET}:/a',
    'x$SECRET:/a',
    '${SECRET:-/secret}:/a',
    '/secret',
    'secret',
    ':/secret',
  ])('leaves out the volume %s and says so', (volume) => {
    const { model, notes } = read(JSON.stringify({ services: { a: { volumes: [volume] } } }));

    expect(model.elements[0]).not.toHaveProperty('description');
    expect(notes).toEqual([NOTE.volumes]);
  });

  it.each([
    '{type: bind, source: /srv/secret, target: /a}',
    '{type: tmpfs, target: /a}',
    '{type: volume, target: /a}',
    '{type: volume, source: /srv/secret, target: /a}',
    '{source: secret, target: /a}',
    "{type: volume, source: 'C:\\secret', target: /a}",
  ])('leaves out the volume %s and says so', (volume) => {
    const { model, notes } = read(`services: {a: {volumes: [${volume}]}}`);

    expect(model.elements[0]).not.toHaveProperty('description');
    expect(notes).toEqual([NOTE.volumes]);
  });

  it('counts a volume and the network "default" as used', () => {
    const { notes } = read(`services: {a: {volumes: [{type: volume, source: data}]}}
volumes: {data: {}}
networks: {default: {}}
`);

    expect(notes).toEqual([NOTE.volumes]);
  });

  it('takes networks, volumes and ports from merge keys', () => {
    const text = `x-a: &a {networks: {<<: {n: }}, ports: [{<<: {target: 80}}]}
services:
  a: {<<: *a}
`;

    expect(servicesOf(text)[0]?.description).toBe('Networks: n.\nPorts: 80.');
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
    ['others', 'services: {a: {restart: always}}'],
    ['others', 'services: {a: {networks: {n: {aliases: [b]}}}}'],
    ['others', 'services: {a: {ports: [{target: 80, host_ip: 127.0.0.1}]}}'],
    [
      'others',
      'services: {a: {volumes: [{type: volume, source: d, target: /d, read_only: true}]}}',
    ],
    ['networkMode', 'services: {a: {network_mode: host}}'],
    ['expose', 'services: {a: {expose: [80]}}'],
    ['volumes', 'services: {a: {tmpfs: /run}}'],
    ['unusedNetworks', 'services: {a: {networks: [x]}}\nnetworks: {x: , y: {}}'],
    ['unusedVolumes', 'services: {a: {}}\nvolumes: {data: }'],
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
    ...(
      [
        ['{networks: n}', 'The "networks" of a service must be a list or a mapping.', 17],
        ['{networks: [5]}', 'An entry of a "networks" list must be text.', 18],
        ['{networks: {n: 5}}', 'An entry of a "networks" mapping must be a mapping.', 21],
        ['{volumes: v}', 'The "volumes" of a service must be a list.', 16],
        ['{volumes: [5]}', 'An entry of a "volumes" list must be text or a mapping.', 17],
        ['{volumes: [{type: 5}]}', 'The "type" of a volume must be text.', 24],
        ['{volumes: [{source: 5}]}', 'The "source" of a volume must be text.', 26],
        ['{volumes: [{target: 5}]}', 'The "target" of a volume must be text.', 26],
        ['{ports: 80}', 'The "ports" of a service must be a list.', 14],
        ['{ports: [8.5]}', 'A port must be text, a whole number or a mapping.', 15],
        ['{ports: [{}]}', 'A port has no "target".', 15],
        ['{ports: [{target: [1]}]}', 'The "target" of a port must be text', 24],
        ['{ports: [{target: 1, published: true}]}', 'The "published" of a port must be', 38],
        ['{ports: [{target: 1, protocol: 1}]}', 'The "protocol" of a port must be text.', 37],
      ] as const
    ).map(
      ([service, message, column]) =>
        [service, `services:\n  a: ${service}\n`, message, 2, column] as [
          string,
          string,
          string,
          number,
          number,
        ],
    ),
    ['networks of a wrong type', 'services: {}\nnetworks: 5\n', 'The "networks" must be', 2, 11],
    [
      'a network of a wrong type',
      'services: {}\nnetworks: {n: 5}\n',
      'An entry of "networks"',
      2,
      15,
    ],
    ['a volume of a wrong type', 'services: {}\nvolumes: {v: 5}\n', 'An entry of "volumes"', 2, 14],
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
    network_mode: ${MARKER}
    expose: [${MARKER}]
    tmpfs: /${MARKER}
    networks: {front: {aliases: [${MARKER}], ipv4_address: ${MARKER}}}
    volumes:
      - /home/${MARKER}:/a
      - ${MARKER}
      - ./${MARKER}:/b:${MARKER}
      - data:/c:${MARKER}
      - {type: bind, source: /${MARKER}, target: /d}
      - {type: volume, source: data, target: /e, volume: {subpath: ${MARKER}}}
    ports: [{target: 80, name: ${MARKER}, host_ip: ${MARKER}}]
  api:
    build: https://user:${MARKER}@example.com/api.git
    environment: [PASSWORD=${MARKER}]
networks:
  front: {driver: ${MARKER}, driver_opts: {password: ${MARKER}}, labels: [${MARKER}]}
  unused: {driver_opts: {password: ${MARKER}}, name: ${MARKER}}
volumes:
  data: {driver: ${MARKER}, driver_opts: {o: "password=${MARKER}"}, name: ${MARKER}}
  other: {driver_opts: {device: /${MARKER}}}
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
    ['networks that are text', `services: {a: {networks: ${MARKER}}}\n`],
    ['settings of a network that are text', `services: {a: {networks: {n: ${MARKER}}}}\n`],
    ['volumes that are text', `services: {a: {volumes: ${MARKER}}}\n`],
    ['a volume with a path that is a list', `services: {a: {volumes: [{source: [${MARKER}]}]}}\n`],
    ['ports that are text', `services: {a: {ports: ${MARKER}}}\n`],
    ['a port without a target', `services: {a: {ports: [{name: ${MARKER}}]}}\n`],
    ['a network of the file that is text', `services: {}\nnetworks: {n: ${MARKER}}\n`],
    ['a volume of the file that is a list', `services: {}\nvolumes: {v: [${MARKER}]}\n`],
    ['options before a wrong value', `networks: {n: {driver_opts: {p: ${MARKER}}}}\nservices: 5\n`],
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
      {
        id: 'compose',
        filePatterns: ['*compose.yaml', '*compose.yml', '*compose.*.yaml', '*compose.*.yml'],
      },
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
