// `convert`, of the two forms, of Mermaid, of SQL, of PlantUML and of Compose files, without a process.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call } from './command-run';

let project: string;

const VALID = `kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
`;

/** An unknown class in line 9. */
const BROKEN = `${VALID}relations:
  - id: places
    kind: association
    from: customer
    to: order
`;

/** The same unknown class, in line 13. */
const BROKEN_JSON = `{
  "kind": "class-diagram",
  "version": 1,
  "name": "Shop",
  "classes": [
    { "id": "order", "name": "Order" }
  ],
  "relations": [
    {
      "id": "places",
      "kind": "association",
      "to": "order",
      "from": "customer"
    }
  ]
}
`;

/** Only an info: an empty package. */
const INFO = `${VALID}packages:
  - id: empty
    name: Empty
`;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'cartouche-'));

  writeFileSync(join(project, 'valid.uml.yaml'), VALID);
  writeFileSync(join(project, 'broken.uml.yaml'), BROKEN);
  writeFileSync(join(project, 'info.uml.yaml'), INFO);
  writeFileSync(join(project, 'broken.uml.json'), BROKEN_JSON);
  writeFileSync(join(project, 'syntax.uml.json'), '{\n  "kind": "class-diagram",\n  "name" 1\n}\n');
  writeFileSync(join(project, 'unknown.uml.yaml'), 'name: x\nkind: flow-chart\n');
  writeFileSync(join(project, 'syntax.uml.yaml'), 'kind: class-diagram\nname: [\n');
  mkdirSync(join(project, 'links'));
  symlinkSync(join(project, 'nowhere'), join(project, 'links', 'dangling.uml.yaml'));
});

afterAll(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

function cartouche(...args: string[]) {
  return call(args, { cwd: project });
}

describe('cartouche convert of Mermaid', () => {
  const MERMAID = 'classDiagram\n  class Order\n  class Line\n  Order *-- Line\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without findings', async () => {
    save('shop.mmd', MERMAID);

    expect(
      await cartouche('convert', 'shop.mmd', '--to', 'yaml', '--out', 'shop.uml.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'shop.uml.yaml'), 'utf8')).toContain('name: shop');
    expect(await cartouche('lint', 'shop.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('reads the one Mermaid block of a Markdown file, and names what it leaves out', async () => {
    save(
      'page.md',
      `# Shop\n\n\`\`\`sh\nls\n\`\`\`\n\n\`\`\`mermaid\n${MERMAID}style Order fill:#fff\n\`\`\`\n`,
    );

    const { status, stdout, stderr } = await cartouche('convert', 'page.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('cartouche: Styles are left out.\n');
    expect(JSON.parse(stdout)).toMatchObject({
      name: 'page',
      classes: [{}, {}],
    });
  });

  it.each([
    ['none.md', '# Nothing\n', 'The file has no Mermaid block.'],
    [
      'two.md',
      '```mermaid\nclassDiagram\n```\n~~~mermaid\nclassDiagram\n~~~\n',
      'The file has 2 Mermaid blocks',
    ],
  ])('says why %s is not converted', async (name, content, message) => {
    save(name, content);

    const { status, stdout, stderr } = await cartouche('convert', name, '--to', 'yaml');

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain(message);
  });

  it.each([
    ['bad.mmd', 'classDiagram\n  A -> B\n', 'bad.mmd:2:3: error format: '],
    ['bad.md', 'x\n\n```mermaid\nclassDiagram\n  A -> B\n```\n', 'bad.md:5:3: error format: '],
  ])('names line and column of a syntax error in %s', async (name, content, start) => {
    save(name, content);

    const { status, stderr } = await cartouche('convert', name, '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith(start)).toBe(true);
  });
});

describe('cartouche convert of a Mermaid entity-relationship diagram', () => {
  const MERMAID = 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    uuid id PK\n  }\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without errors', async () => {
    save('crm.mmd', MERMAID);

    expect(await cartouche('convert', 'crm.mmd', '--to', 'yaml', '--out', 'crm.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'crm.er.yaml'), 'utf8')).toContain('kind: er-diagram');
    expect((await cartouche('lint', 'crm.er.yaml')).status).toBe(0);
  });

  it('reads the Mermaid block of a Markdown file, and names what it leaves out', async () => {
    save('crm.md', `# CRM\n\n\`\`\`mermaid\n${MERMAID}  style ORDER fill:#fff\n\`\`\`\n`);

    const { status, stdout, stderr } = await cartouche('convert', 'crm.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('cartouche: Styles are left out.\n');
    expect(JSON.parse(stdout)).toMatchObject({
      name: 'crm',
      entities: [{}, {}],
    });
  });

  it('names line and column of a syntax error', async () => {
    save('bad-er.mmd', 'erDiagram\n  A ||--x{ B : y\n');

    const { status, stderr } = await cartouche('convert', 'bad-er.mmd', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith('bad-er.mmd:2:9: error format: ')).toBe(true);
  });
});

describe('cartouche convert of SQL', () => {
  it('finds the reader of *.sql files and prints its notices', async () => {
    writeFileSync(
      join(project, 'store.sql'),
      "CREATE TABLE item (id int PRIMARY KEY);\nINSERT INTO item VALUES ('secret');\n",
    );

    expect(
      await cartouche('convert', 'store.sql', '--to', 'yaml', '--out', 'store.er.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: 'cartouche: Statements on data, such as INSERT, are left out.\n',
    });
    expect(readFileSync(join(project, 'store.er.yaml'), 'utf8')).toContain('kind: er-diagram');
    expect((await cartouche('lint', 'store.er.yaml')).status).toBe(0);
  });
});

describe('cartouche convert of DBML', () => {
  it('finds the reader of *.dbml files and prints its notices', async () => {
    writeFileSync(
      join(project, 'stock.dbml'),
      "Table item {\n  id int [pk]\n}\nEnum state {\n  'secret'\n}\n",
    );

    expect(
      await cartouche('convert', 'stock.dbml', '--to', 'yaml', '--out', 'stock.er.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: 'cartouche: Enumerations are left out.\n',
    });
    expect(readFileSync(join(project, 'stock.er.yaml'), 'utf8')).toContain('kind: er-diagram');
    expect((await cartouche('lint', 'stock.er.yaml')).status).toBe(0);
  });
});

describe('cartouche convert of a Mermaid sequence diagram', () => {
  const MERMAID = 'sequenceDiagram\n  Alice->>+Bob: hello\n  Bob-->>-Alice: hi\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without findings', async () => {
    save('talk.mmd', MERMAID);

    expect(
      await cartouche('convert', 'talk.mmd', '--to', 'yaml', '--out', 'talk.uml.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'talk.uml.yaml'), 'utf8')).toContain(
      'kind: sequence-diagram',
    );
    expect(await cartouche('lint', 'talk.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('reads the Mermaid block of a Markdown file, and names what it leaves out', async () => {
    save('talk.md', `# Talk\n\n\`\`\`mermaid\n${MERMAID}  autonumber 10\n\`\`\`\n`);

    const { status, stdout, stderr } = await cartouche('convert', 'talk.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe(
      'cartouche: All messages are numbered from 1; a start, step or stop of autonumber is left out.\n',
    );
    expect(JSON.parse(stdout)).toMatchObject({
      name: 'talk',
      numbered: true,
      participants: [{}, {}],
    });
  });

  it('names line and column of a syntax error', async () => {
    save('bad.md', 'x\n\n```mermaid\nsequenceDiagram\n  A->B\n```\n');

    const { status, stderr } = await cartouche('convert', 'bad.md', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith('bad.md:5:7: error format: ')).toBe(true);
  });

  it('says that other kinds of Mermaid diagrams are not read', async () => {
    save('plan.mmd', 'gantt\n');

    const { status, stderr } = await cartouche('convert', 'plan.mmd', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr).toContain(
      'Only class, sequence, state and entity-relationship diagrams, mind maps and flowcharts are read; ' +
        '"classDiagram", "sequenceDiagram", "stateDiagram-v2", "stateDiagram", "erDiagram", "mindmap", ' +
        '"flowchart" or "graph" is expected here',
    );
  });
});

describe('cartouche convert of a Mermaid state diagram', () => {
  const MERMAID = 'stateDiagram-v2\n  [*] --> Still\n  Still --> Moving : push\n  Moving --> [*]\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without errors', async () => {
    save('motion.mmd', MERMAID);

    expect(
      await cartouche('convert', 'motion.mmd', '--to', 'yaml', '--out', 'motion.uml.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    const written = readFileSync(join(project, 'motion.uml.yaml'), 'utf8');
    expect(written).toContain('kind: state-diagram\n');
    expect(written).toContain('name: motion\n');
    expect(written).toContain('trigger: push\n');
    expect((await cartouche('lint', 'motion.uml.yaml')).status).toBe(0);
  });

  it('names what it leaves out on standard error', async () => {
    save('forked.mmd', `${MERMAID}  state f <<fork>>\n  Moving --> f\n  style Still fill:#fff\n`);

    const { status, stdout, stderr } = await cartouche('convert', 'forked.mmd', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('cartouche: Styles are left out.\n');
    expect(JSON.parse(stdout)).toMatchObject({
      states: [{}, {}, {}, {}, { type: 'fork' }],
      transitions: [{}, {}, {}, { to: 'f' }],
    });
  });

  it('reads the Mermaid block of a Markdown file', async () => {
    save('machine.md', `# Machine\n\n\`\`\`mermaid\n${MERMAID}\`\`\`\n`);

    const { status, stdout, stderr } = await cartouche('convert', 'machine.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toMatchObject({
      kind: 'state-diagram',
      name: 'machine',
      transitions: [{}, {}, {}],
    });
  });

  it('gives the line of an error in the Mermaid block of a Markdown file', async () => {
    save('motion.md', '# Motion\n\n```mermaid\nstateDiagram\n  state a <<x>>\n```\n');

    const { status, stderr } = await cartouche('convert', 'motion.md', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr).toBe(
      'motion.md:5:11: error format: A choice, fork or join is written as "state name <<fork>>"\n',
    );
  });
});

describe('cartouche convert', () => {
  const read = (name: string) => readFileSync(join(project, name), 'utf8');
  const JSON_FORM = `{
  "kind": "class-diagram",
  "version": 1,
  "name": "Shop",
  "classes": [
    {
      "id": "order",
      "name": "Order"
    }
  ]
}
`;

  it('writes JSON in its fixed form and YAML back without loss', async () => {
    expect(await cartouche('convert', 'valid.uml.yaml', '--to', 'json')).toEqual({
      status: 0,
      stdout: JSON_FORM,
      stderr: '',
    });

    await cartouche('convert', 'valid.uml.yaml', '--to', 'json', '--out', 'copy.uml.json');
    const back = await cartouche(
      'convert',
      'copy.uml.json',
      '--to',
      'yaml',
      '--out',
      'copy.uml.yaml',
    );

    expect(back).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(read('copy.uml.json')).toBe(JSON_FORM);
    expect(read('copy.uml.yaml')).toBe(VALID);
  });

  it('converts a diagram that has findings', async () => {
    const { status, stdout } = await cartouche('convert', 'broken.uml.json', '--to', 'yaml');

    expect(status).toBe(0);
    expect(stdout).toContain('from: customer');
  });

  it('takes JSON for export', async () => {
    const { status, stdout } = await cartouche('export', 'broken.uml.json', '--to', 'svg');

    expect(status).toBe(0);
    expect(stdout).toMatch(/^<svg /);
  });

  it('replaces an existing file only with --force', async () => {
    writeFileSync(join(project, 'taken.uml.json'), 'mine');
    const args = ['convert', 'valid.uml.yaml', '--to', 'json', '--out', 'taken.uml.json'];

    expect((await cartouche(...args)).status).toBe(2);
    expect(read('taken.uml.json')).toBe('mine');
    expect((await cartouche(...args, '--force')).status).toBe(0);
    expect(read('taken.uml.json')).toBe(JSON_FORM);
  });

  it.each([
    ['convert', 'json', 'valid.uml.yaml'],
    ['export', 'json', 'valid.uml.yaml'],
    ['convert', 'yaml', 'broken.uml.json'],
  ])('%s --to %s never changes the form of a kept file, %s', async (command, to, file) => {
    const before = read(file);

    const { status, stderr } = await cartouche(command, file, '--to', to, '--out', file, '--force');

    expect(status).toBe(2);
    expect(stderr).toContain(`"${file}" is a name for`);
    expect(read(file)).toBe(before);
  });

  it('exits 1 for an unreadable diagram', async () => {
    const { status, stdout, stderr } = await cartouche(
      'convert',
      'syntax.uml.json',
      '--to',
      'yaml',
    );

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toMatch(/^syntax\.uml\.json:3:10: error format: /);
  });

  it.each([
    ['no --to', ['valid.uml.yaml']],
    ['a target of export', ['valid.uml.yaml', '--to', 'svg']],
    ['an option of export', ['valid.uml.yaml', '--to', 'json', '--theme', 'dark']],
    ['two files', ['valid.uml.yaml', 'info.uml.yaml', '--to', 'json']],
  ])('exits 2 for %s', async (_, args) => {
    const { status, stdout, stderr } = await cartouche('convert', ...args);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('cartouche convert <file>');
  });
});

describe('cartouche convert of a Mermaid mind map', () => {
  it('picks the reader of mind maps among those of *.mmd files', async () => {
    writeFileSync(join(project, 'ideas.mmd'), 'mindmap\n  root((Ideas))\n    Travel\n');

    const { status, stderr } = await cartouche(
      'convert',
      'ideas.mmd',
      '--to',
      'yaml',
      '--out',
      'ideas.mindmap.yaml',
    );

    expect(status).toBe(0);
    expect(stderr).toContain('Shapes of nodes are left out');
    expect((await cartouche('lint', 'ideas.mindmap.yaml')).status).toBe(0);
  });
});

describe('cartouche convert of a Compose file', () => {
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const COMPOSE = `services:
  web:
    image: nginx:\${TAG:-latest}
    depends_on: [db]
    environment:
      PASSWORD: hunter2
  db:
    image: postgres:17
`;

  it.each(['compose.yaml', 'docker-compose.yml'])(
    'converts %s into a deployment diagram without findings, and names what it leaves out',
    async (name) => {
      save(name, COMPOSE);

      const { status, stdout, stderr } = await cartouche('convert', name, '--to', 'yaml');

      expect(status).toBe(0);
      expect(stderr).toBe(
        'cartouche: Other settings of services, such as environment and restart, are left out.\n',
      );
      expect(stdout).toBe(`kind: deployment-diagram
version: 1
name: ${name.replace(/\..*/, '')}
elements:
  - id: web
    name: web
    stereotype: container
    description: "Depends on: db."
  - id: image:web
    type: artifact
    name: nginx:\${TAG:-latest}
    parent: web
  - id: db
    name: db
    stereotype: container
  - id: image:db
    type: artifact
    name: postgres:17
    parent: db
relations:
  - id: path:web:db
    kind: communication-path
    from: web
    to: db
`);
    },
  );

  it('is described in the help with all that it writes into the diagram', async () => {
    const help = (await cartouche('--help')).stdout.replace(/\s+/g, ' ');

    expect(help).toContain(
      'services, images, dependencies, networks, named volumes with their paths in the container and ' +
        'published ports, no other values.',
    );
  });

  it('reads a diagram with such a name as a diagram', async () => {
    save('compose.yaml', VALID);

    expect(await cartouche('convert', 'compose.yaml', '--to', 'yaml')).toEqual({
      status: 0,
      stdout: VALID,
      stderr: '',
    });
  });

  it('reads a Compose file with another name as a diagram, which it is not', async () => {
    save('services.yaml', COMPOSE);

    const { status, stderr } = await cartouche('convert', 'services.yaml', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr).toContain('The field "kind" is missing.');
  });

  it('names line and column of an error, without the text there', async () => {
    save('compose.yaml', 'services:\n  web:\n    command: "hunter2\n');

    const { status, stdout, stderr } = await cartouche('convert', 'compose.yaml', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toMatch(/^compose\.yaml:\d+:\d+: error format: The file cannot be read as YAML/);
    expect(stderr).not.toContain('hunter2');
  });
});

describe('cartouche convert of a PlantUML class diagram', () => {
  it('reads the file and prints what it leaves out', async () => {
    writeFileSync(
      join(project, 'shop.puml'),
      '@startuml\nskinparam monochrome true\nclass Order\n@enduml\n',
    );

    expect(
      await cartouche('convert', 'shop.puml', '--to', 'yaml', '--out', 'puml.uml.yaml'),
    ).toEqual({ status: 0, stdout: '', stderr: 'cartouche: Skin parameters are left out.\n' });
    expect(readFileSync(join(project, 'puml.uml.yaml'), 'utf8')).toContain('name: Order');
  });
});

describe('cartouche convert of a PlantUML sequence diagram', () => {
  it('picks the reader of sequence diagrams by the content of a *.puml file', async () => {
    writeFileSync(
      join(project, 'call.puml'),
      '@startuml\nparticipant Shop\nShop -> Store : order\nnote right : n\n@enduml\n',
    );

    expect(
      await cartouche('convert', 'call.puml', '--to', 'yaml', '--out', 'call.uml.yaml'),
    ).toEqual({
      status: 0,
      stdout: '',
      stderr: 'cartouche: Notes left or right are read as notes on a participant.\n',
    });
    expect(readFileSync(join(project, 'call.uml.yaml'), 'utf8')).toContain(
      'kind: sequence-diagram',
    );
    expect((await cartouche('lint', 'call.uml.yaml')).status).toBe(0);
  });
});
