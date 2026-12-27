// The built command, from the package that `npm pack` makes, installed outside the workspace.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installPacked } from './pack';

let project: string;
let installed: string;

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
  installed = installPacked(project);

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
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(installed, 'dist', 'cli.js'), ...args],
    { cwd: project, encoding: 'utf8' },
  );
  return { status, stdout, stderr };
}

describe('cartouche lint', () => {
  it('says nothing about a file without findings and exits 0', () => {
    expect(cartouche('lint', 'valid.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('prints a finding with file and line and exits 1', () => {
    const { status, stdout } = cartouche('lint', 'broken.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toBe(
      'broken.uml.yaml:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
    );
  });

  it('checks JSON and places its findings', () => {
    const { status, stdout } = cartouche('lint', 'broken.uml.json');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.uml\.json:13:15: error unknown-class: /);
  });

  it('places a syntax error of JSON', () => {
    const { status, stdout } = cartouche('lint', 'syntax.uml.json');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^syntax\.uml\.json:3:10: error format: Not valid JSON: /);
  });

  it('exits 0 when the findings are no errors', () => {
    const { status, stdout } = cartouche('lint', 'info.uml.yaml');

    expect(status).toBe(0);
    expect(stdout).toBe(
      'info.uml.yaml:8:5: info empty-package: The package "Empty" has no classes\n',
    );
  });

  it('prints JSON', () => {
    const { status, stdout } = cartouche('lint', '--format', 'json', 'broken.uml.yaml');

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      findings: [
        {
          file: 'broken.uml.yaml',
          line: 10,
          column: 11,
          severity: 'error',
          code: 'unknown-class',
          message: 'The relation "places" refers to the unknown class "customer" in "from"',
          elementId: 'places',
        },
      ],
    });
  });

  it('prints an empty list as JSON when there is nothing to say', () => {
    const { status, stdout } = cartouche('lint', '--format=json', 'valid.uml.yaml');

    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual({ findings: [] });
  });

  it('prints an error as a workflow command of GitHub Actions and exits 1', () => {
    expect(cartouche('lint', '--format', 'github', 'broken.uml.yaml')).toEqual({
      status: 1,
      stdout:
        '::error file=broken.uml.yaml,line=10,col=11,title=unknown-class::The relation "places" refers to the unknown class "customer" in "from"\n',
      stderr: '',
    });
  });

  it('prints an info as a notice and a warning as a warning, and exits 0', () => {
    writeFileSync(
      join(project, 'warning.uml.yaml'),
      `${INFO}relations:
  - id: parts
    kind: dependency
    from: order
    to: order
    navigable: to
`,
    );

    const { status, stdout } = cartouche('lint', '--format=github', 'warning.uml.yaml');

    expect(status).toBe(0);
    expect(stdout).toMatch(
      /^::warning file=warning\.uml\.yaml,line=15,col=16,title=navigable-without-association::/m,
    );
    expect(stdout).toMatch(
      /^::notice file=warning\.uml\.yaml,line=\d+,col=\d+,title=empty-package::/m,
    );
  });

  it('escapes the file and the message of a workflow command', () => {
    // Not a ":" in the name, which Windows does not take.
    const file = '100%,a.uml.yaml';
    writeFileSync(
      join(project, file),
      `${VALID}packages:\n  - id: empty\n    name: "50%0A: a, b\\r\\nc"\n`,
    );

    const { stdout } = cartouche('lint', '--format', 'github', file);

    expect(stdout).toBe(
      '::notice file=100%25%2Ca.uml.yaml,line=8,col=5,title=empty-package::The package "50%250A: a, b%0D%0Ac" has no classes\n',
    );
  });

  it('prints nothing for GitHub Actions when there is nothing to say', () => {
    expect(cartouche('lint', '--format', 'github', 'valid.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('exits 2 on wrong use also with --format github', () => {
    const { status, stdout, stderr } = cartouche('lint', '--format', 'github', 'missing.uml.yaml');

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('No file matches "missing.uml.yaml"');
  });

  it('reports a file of an unknown kind as an error that names it', () => {
    const { status, stdout } = cartouche('lint', 'unknown.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^unknown\.uml\.yaml:2:7: error format: Unknown kind "flow-chart"\./);
  });

  it('reports a syntax error with its line', () => {
    const { status, stdout } = cartouche('lint', 'syntax.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^syntax\.uml\.yaml:[23]:\d+: error format: /);
  });

  it('expands globs and checks a file once', () => {
    const { status, stdout } = cartouche('lint', '*o*.uml.yaml', 'broken.uml.yaml');

    expect(status).toBe(1);
    expect(
      stdout
        .trimEnd()
        .split('\n')
        .map((line) => line.split(':')[0]),
    ).toEqual(['broken.uml.yaml', 'info.uml.yaml', 'unknown.uml.yaml']);
  });

  it.each([
    ['no command', []],
    ['an unknown command', ['fix', 'valid.uml.yaml']],
    ['no files', ['lint']],
    ['an unknown option', ['lint', '--fix', 'valid.uml.yaml']],
    ['an unknown format', ['lint', '--format', 'xml', 'valid.uml.yaml']],
    ['a file that does not exist', ['lint', 'broken.uml.yaml', 'missing.uml.yaml']],
    ['a glob that matches nothing', ['lint', '*.nothing']],
    ['a directory', ['lint', '.']],
  ])('exits 2 for %s', (_, args) => {
    const { status, stdout, stderr } = cartouche(...args);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('Usage: cartouche lint');
  });

  it.each([
    ['by its path', 'links/dangling.uml.yaml'],
    ['by a glob', 'links/*.yaml'],
  ])('exits 2 for a broken symlink named %s', (_, pattern) => {
    const { status, stdout, stderr } = cartouche('lint', 'broken.uml.yaml', pattern);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('cartouche: Cannot read "links/dangling.uml.yaml": ENOENT');
  });

  it('prints the version of its package for --version', () => {
    const out = join(project, 'release');
    execFileSync(process.execPath, [
      fileURLToPath(new URL('../package.mjs', import.meta.url)),
      '1.2.3-rc004',
      '--no-build',
      '--out',
      out,
    ]);
    // The same file under a name that stays, for a link to the latest release.
    expect(readdirSync(out).sort()).toEqual([
      'cartouche.tgz',
      'gravionlabs-cartouche-1.2.3-rc004.tgz',
    ]);
    execFileSync('tar', ['-xzf', join(out, 'cartouche.tgz'), '-C', out]);
    symlinkSync(join(project, 'node_modules'), join(out, 'node_modules'), 'junction');
    const packed = spawnSync(
      process.execPath,
      [join(out, 'package', 'dist', 'cli.js'), '--version'],
      { encoding: 'utf8' },
    );

    expect(packed.stderr).toBe('');
    expect(packed.stdout).toBe('1.2.3-rc004\n');
    expect(cartouche('--version')).toMatchObject({
      status: 0,
      stdout: '0.0.0\n',
    });
  });

  it('prints its usage for --help', () => {
    const { status, stdout } = cartouche('--help');

    expect(status).toBe(0);
    expect(stdout).toContain('Usage: cartouche lint');
  });
});

describe('cartouche convert of Mermaid', () => {
  const MERMAID = 'classDiagram\n  class Order\n  class Line\n  Order *-- Line\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without findings', () => {
    save('shop.mmd', MERMAID);

    expect(cartouche('convert', 'shop.mmd', '--to', 'yaml', '--out', 'shop.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'shop.uml.yaml'), 'utf8')).toContain('name: shop');
    expect(cartouche('lint', 'shop.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('reads the one Mermaid block of a Markdown file, and names what it leaves out', () => {
    save(
      'page.md',
      `# Shop\n\n\`\`\`sh\nls\n\`\`\`\n\n\`\`\`mermaid\n${MERMAID}style Order fill:#fff\n\`\`\`\n`,
    );

    const { status, stdout, stderr } = cartouche('convert', 'page.md', '--to', 'json');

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
  ])('says why %s is not converted', (name, content, message) => {
    save(name, content);

    const { status, stdout, stderr } = cartouche('convert', name, '--to', 'yaml');

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain(message);
  });

  it.each([
    ['bad.mmd', 'classDiagram\n  A -> B\n', 'bad.mmd:2:3: error format: '],
    ['bad.md', 'x\n\n```mermaid\nclassDiagram\n  A -> B\n```\n', 'bad.md:5:3: error format: '],
  ])('names line and column of a syntax error in %s', (name, content, start) => {
    save(name, content);

    const { status, stderr } = cartouche('convert', name, '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith(start)).toBe(true);
  });
});

describe('cartouche convert of a Mermaid entity-relationship diagram', () => {
  const MERMAID = 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    uuid id PK\n  }\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without errors', () => {
    save('crm.mmd', MERMAID);

    expect(cartouche('convert', 'crm.mmd', '--to', 'yaml', '--out', 'crm.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'crm.er.yaml'), 'utf8')).toContain('kind: er-diagram');
    expect(cartouche('lint', 'crm.er.yaml').status).toBe(0);
  });

  it('reads the Mermaid block of a Markdown file, and names what it leaves out', () => {
    save('crm.md', `# CRM\n\n\`\`\`mermaid\n${MERMAID}  style ORDER fill:#fff\n\`\`\`\n`);

    const { status, stdout, stderr } = cartouche('convert', 'crm.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('cartouche: Styles are left out.\n');
    expect(JSON.parse(stdout)).toMatchObject({ name: 'crm', entities: [{}, {}] });
  });

  it('names line and column of a syntax error', () => {
    save('bad-er.mmd', 'erDiagram\n  A ||--x{ B : y\n');

    const { status, stderr } = cartouche('convert', 'bad-er.mmd', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith('bad-er.mmd:2:9: error format: ')).toBe(true);
  });
});

describe('cartouche convert of a Mermaid sequence diagram', () => {
  const MERMAID = 'sequenceDiagram\n  Alice->>+Bob: hello\n  Bob-->>-Alice: hi\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without findings', () => {
    save('talk.mmd', MERMAID);

    expect(cartouche('convert', 'talk.mmd', '--to', 'yaml', '--out', 'talk.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(readFileSync(join(project, 'talk.uml.yaml'), 'utf8')).toContain(
      'kind: sequence-diagram',
    );
    expect(cartouche('lint', 'talk.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('reads the Mermaid block of a Markdown file, and names what it leaves out', () => {
    save('talk.md', `# Talk\n\n\`\`\`mermaid\n${MERMAID}  autonumber\n\`\`\`\n`);

    const { status, stdout, stderr } = cartouche('convert', 'talk.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('cartouche: The numbering of messages (autonumber) is left out.\n');
    expect(JSON.parse(stdout)).toMatchObject({
      name: 'talk',
      participants: [{}, {}],
    });
  });

  it('names line and column of a syntax error', () => {
    save('bad.md', 'x\n\n```mermaid\nsequenceDiagram\n  A->B\n```\n');

    const { status, stderr } = cartouche('convert', 'bad.md', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr.startsWith('bad.md:5:7: error format: ')).toBe(true);
  });

  it('says that other kinds of Mermaid diagrams are not read', () => {
    save('flow.mmd', 'flowchart TD\n');

    const { status, stderr } = cartouche('convert', 'flow.mmd', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr).toContain(
      'Only class, sequence, state and entity-relationship diagrams are read; "classDiagram", ' +
        '"sequenceDiagram", "stateDiagram-v2", "stateDiagram" or "erDiagram" is expected here',
    );
  });
});

describe('cartouche convert of a Mermaid state diagram', () => {
  const MERMAID = 'stateDiagram-v2\n  [*] --> Still\n  Still --> Moving : push\n  Moving --> [*]\n';
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);

  it('converts a Mermaid file into a diagram without errors', () => {
    save('motion.mmd', MERMAID);

    expect(cartouche('convert', 'motion.mmd', '--to', 'yaml', '--out', 'motion.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    const written = readFileSync(join(project, 'motion.uml.yaml'), 'utf8');
    expect(written).toContain('kind: state-diagram\n');
    expect(written).toContain('name: motion\n');
    expect(written).toContain('trigger: push\n');
    expect(cartouche('lint', 'motion.uml.yaml').status).toBe(0);
  });

  it('names what it leaves out on standard error', () => {
    save('forked.mmd', `${MERMAID}  state f <<fork>>\n  Moving --> f\n  style Still fill:#fff\n`);

    const { status, stdout, stderr } = cartouche('convert', 'forked.mmd', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe(
      'cartouche: Choice, fork and join are left out, with their transitions.\n' +
        'cartouche: Styles are left out.\n',
    );
    expect(JSON.parse(stdout)).toMatchObject({
      states: [{}, {}, {}, {}],
      transitions: [{}, {}, {}],
    });
  });

  it('reads the Mermaid block of a Markdown file', () => {
    save('machine.md', `# Machine\n\n\`\`\`mermaid\n${MERMAID}\`\`\`\n`);

    const { status, stdout, stderr } = cartouche('convert', 'machine.md', '--to', 'json');

    expect(status).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toMatchObject({
      kind: 'state-diagram',
      name: 'machine',
      transitions: [{}, {}, {}],
    });
  });

  it('gives the line of an error in the Mermaid block of a Markdown file', () => {
    save('motion.md', '# Motion\n\n```mermaid\nstateDiagram\n  state a <<x>>\n```\n');

    const { status, stderr } = cartouche('convert', 'motion.md', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stderr).toBe(
      'motion.md:5:11: error format: A choice, fork or join is written as "state name <<fork>>"\n',
    );
  });
});

describe('cartouche and a state diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('order.state.uml.yaml', sample));

  it('checks it and places a finding', () => {
    const sampled = cartouche('lint', 'order.state.uml.yaml');
    expect(sampled).toMatchObject({ status: 0, stderr: '' });
    // The sample leaves the initial state inside "Open" out: a warning, which is no error.
    expect(sampled.stdout).toMatch(
      /^order\.state\.uml\.yaml:\d+:\d+: warning missing-initial-state: /,
    );
    save('broken.state.uml.yaml', sample.replace('to: paid', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.state.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.state\.uml\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /stateDiagram-v2/],
    ['md', /!\[[^\]]*\]\(order\.state\.svg\)/],
    ['json', /"kind": "state-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'order.state.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche('convert', 'order.state.uml.yaml', '--to', 'json', '--out', 'state-copy.uml.json');

    expect(
      cartouche('convert', 'state-copy.uml.json', '--to', 'yaml', '--out', 'state-copy.uml.yaml')
        .status,
    ).toBe(0);
    expect(read('state-copy.uml.yaml')).toBe(
      cartouche('convert', 'order.state.uml.yaml', '--to', 'yaml').stdout,
    );
  });

  it('finds no difference between it and itself', () => {
    expect(cartouche('diff', 'order.state.uml.yaml', 'order.state.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('ships the schema of the format', () => {
    const schema = JSON.parse(
      readFileSync(join(installed, 'dist/state-diagram.schema.json'), 'utf8'),
    );

    expect(schema).toHaveProperty('properties.states');
  });
});

describe('cartouche and an activity diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/activity-diagram/order.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('order.activity.uml.yaml', sample));

  it('checks it and places a finding', () => {
    expect(cartouche('lint', 'order.activity.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.activity.uml.yaml', sample.replace('to: check', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.activity.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.activity\.uml\.yaml:\d+:\d+: error unknown-node: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(order\.activity\.svg\)/],
    ['json', /"kind": "activity-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'order.activity.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche(
      'convert',
      'order.activity.uml.yaml',
      '--to',
      'json',
      '--out',
      'activity-copy.uml.json',
    );

    expect(
      cartouche(
        'convert',
        'activity-copy.uml.json',
        '--to',
        'yaml',
        '--out',
        'activity-copy.uml.yaml',
      ).status,
    ).toBe(0);
    expect(read('activity-copy.uml.yaml')).toBe(
      cartouche('convert', 'order.activity.uml.yaml', '--to', 'yaml').stdout,
    );
  });

  it('says what changed in it', () => {
    save('changed.activity.uml.yaml', sample.replace('name: Pack goods', 'name: Pack'));

    expect(cartouche('diff', 'order.activity.uml.yaml', 'changed.activity.uml.yaml')).toMatchObject(
      {
        status: 1,
        stdout: 'changed node "Pack": name "Pack goods" → "Pack"\n',
        stderr: '',
      },
    );
  });

  it('ships the schema of the format', () => {
    const schema = JSON.parse(
      readFileSync(join(installed, 'dist/activity-diagram.schema.json'), 'utf8'),
    );

    expect(schema).toHaveProperty('properties.nodes');
  });
});

describe('cartouche and a component diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/component-diagram/shop.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('shop.component.uml.yaml', sample));

  it('checks it and places a finding', () => {
    expect(cartouche('lint', 'shop.component.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.component.uml.yaml', sample.replace('to: store', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.component.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.component\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(shop\.component\.svg\)/],
    ['json', /"kind": "component-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'shop.component.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche(
      'convert',
      'shop.component.uml.yaml',
      '--to',
      'json',
      '--out',
      'component-copy.uml.json',
    );

    expect(
      cartouche(
        'convert',
        'component-copy.uml.json',
        '--to',
        'yaml',
        '--out',
        'component-copy.uml.yaml',
      ).status,
    ).toBe(0);
    expect(read('component-copy.uml.yaml')).toBe(
      cartouche('convert', 'shop.component.uml.yaml', '--to', 'yaml').stdout,
    );
  });

  it('finds no difference between it and itself', () => {
    expect(cartouche('diff', 'shop.component.uml.yaml', 'shop.component.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('ships the schema of the format', () => {
    const schema = JSON.parse(
      readFileSync(join(installed, 'dist/component-diagram.schema.json'), 'utf8'),
    );

    expect(schema).toHaveProperty('properties.elements');
  });
});

describe('cartouche and a use case diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/use-case-diagram/shop.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('shop.use-case.uml.yaml', sample));

  it('checks it and places a finding', () => {
    // The sample has a use case that nobody takes part in, which is only a warning.
    const checked = cartouche('lint', 'shop.use-case.uml.yaml');
    expect(checked).toMatchObject({ status: 0, stderr: '' });
    expect(checked.stdout).toMatch(/^shop\.use-case\.uml\.yaml:\d+:\d+: warning unused-use-case: /);
    save('broken.use-case.uml.yaml', sample.replace('to: pay', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.use-case.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.use-case\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(shop\.use-case\.svg\)/],
    ['json', /"kind": "use-case-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'shop.use-case.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche(
      'convert',
      'shop.use-case.uml.yaml',
      '--to',
      'json',
      '--out',
      'use-case-copy.uml.json',
    );

    expect(
      cartouche(
        'convert',
        'use-case-copy.uml.json',
        '--to',
        'yaml',
        '--out',
        'use-case-copy.uml.yaml',
      ).status,
    ).toBe(0);
    expect(read('use-case-copy.uml.yaml')).toBe(
      cartouche('convert', 'shop.use-case.uml.yaml', '--to', 'yaml').stdout,
    );
  });

  it('compares it with itself', () => {
    expect(cartouche('diff', 'shop.use-case.uml.yaml', 'shop.use-case.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('ships the schema of the format', () => {
    const schema = JSON.parse(
      readFileSync(join(installed, 'dist/use-case-diagram.schema.json'), 'utf8'),
    );

    expect(schema).toHaveProperty('properties.elements');
  });
});

describe('cartouche and an entity-relationship diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../er/src/testing/shop.er.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => {
    mkdirSync(join(project, 'er'));
    save('er/shop.er.yaml', sample);
  });

  it('checks it, also by a glob and as JSON', () => {
    expect(cartouche('lint', 'er/*.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      cartouche('convert', 'er/shop.er.yaml', '--to', 'json', '--out', 'er/shop.er.json').status,
    ).toBe(0);
    expect(cartouche('lint', 'er/*.er.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('places a finding', () => {
    save('broken.er.yaml', sample.replace('to: order-line', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.er.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.er\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /erDiagram/],
    ['md', /!\[[^\]]*\]\(shop\.svg\)/],
    ['json', /"kind": "er-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'er/shop.er.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts its JSON copy back without loss', () => {
    cartouche('convert', 'er/shop.er.yaml', '--to', 'json', '--out', 'copy.er.json', '--force');

    expect(
      cartouche('convert', 'copy.er.json', '--to', 'yaml', '--out', 'copy.er.yaml').status,
    ).toBe(0);
    expect(read('copy.er.yaml')).toBe(
      cartouche('convert', 'er/shop.er.yaml', '--to', 'yaml').stdout,
    );
  });

  it('compares it with another state', () => {
    save('new.er.yaml', sample.replace('label: places', 'label: makes'));

    expect(cartouche('diff', 'er/shop.er.yaml', 'er/shop.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(cartouche('diff', 'er/shop.er.yaml', 'new.er.yaml')).toEqual({
      status: 1,
      stdout: 'changed relationship "makes": label "places" → "makes"\n',
      stderr: '',
    });
  });

  it('ships the schema of the format', () => {
    const schema = JSON.parse(readFileSync(join(installed, 'dist/er-diagram.schema.json'), 'utf8'));

    expect(schema).toHaveProperty('properties.entities');
  });
});

describe('cartouche with standard input', () => {
  const MERMAID = 'classDiagram\n  class Order\n';

  function piped(input: string, ...args: string[]) {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(installed, 'dist', 'cli.js'), ...args],
      { cwd: project, encoding: 'utf8', input },
    );
    return { status, stdout, stderr };
  }

  it('lint - names the text <stdin> in its findings', () => {
    expect(piped(VALID, 'lint', '-')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(piped(BROKEN, 'lint', '-')).toEqual({
      status: 1,
      stdout:
        '<stdin>:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
      stderr: '',
    });
    expect(JSON.parse(piped(BROKEN_JSON, 'lint', '--format', 'json', '-').stdout)).toMatchObject({
      findings: [{ file: '<stdin>', line: 13, code: 'unknown-class' }],
    });
    expect(piped(INFO, 'lint', '-').status).toBe(0);
  });

  it('lint - reports an empty input and stands next to files, once', () => {
    expect(piped('', 'lint', '-')).toMatchObject({
      status: 1,
      stdout: expect.stringMatching(/^<stdin>:1:1: error format: /),
    });

    const { status, stdout } = piped(BROKEN, 'lint', 'info.uml.yaml', '-', '-');

    expect(status).toBe(1);
    expect(stdout.trimEnd().split('\n')).toEqual([
      expect.stringMatching(/^info\.uml\.yaml:/),
      expect.stringMatching(/^<stdin>:10:11: /),
    ]);
  });

  it('lint reads a file named "-" by its path or a glob, not standard input', () => {
    const folder = mkdtempSync(join(project, 'dash-'));
    writeFileSync(join(folder, '-'), BROKEN);
    const name = folder.slice(project.length + 1);

    for (const pattern of [`${name}/*`, `${name}/-`]) {
      expect(piped(VALID, 'lint', pattern).stdout).toMatch(/error unknown-class/);
    }
    const { stdout } = spawnSync(
      process.execPath,
      [join(installed, 'dist', 'cli.js'), 'lint', '*'],
      { cwd: folder, encoding: 'utf8', input: VALID },
    );
    expect(stdout).toMatch(/^\.\/-:10:11: error unknown-class/);
  });

  it.each(['svg', 'mermaid', 'json'])('export - --to %s writes what the file gives', (to) => {
    const fromFile = cartouche('export', 'valid.uml.yaml', '--to', to);

    expect(fromFile.status).toBe(0);
    expect(piped(VALID, 'export', '-', '--to', to)).toEqual(fromFile);
  });

  it('export - --to png writes a PNG', () => {
    const result = piped(VALID, 'export', '-', '--to', 'png', '--out', 'piped.png');

    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(project, 'piped.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('export - --to md names its picture after --out', () => {
    const result = piped(VALID, 'export', '-', '--to', 'md', '--out', 'piped.md');

    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(project, 'piped.md'), 'utf8')).toContain('piped.svg');
  });

  it('export - --to md needs --out', () => {
    const { status, stdout, stderr } = piped(VALID, 'export', '-', '--to', 'md');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain('needs --out');
  });

  it('convert - writes both forms', () => {
    const json = piped(VALID, 'convert', '-', '--to', 'json');

    expect(json).toEqual(cartouche('convert', 'valid.uml.yaml', '--to', 'json'));
    expect(piped(json.stdout, 'convert', '-', '--to', 'yaml')).toEqual({
      status: 0,
      stdout: VALID,
      stderr: '',
    });
  });

  it.each([
    ['convert', 'yaml'],
    ['convert', 'json'],
    ['export', 'svg'],
  ])('%s - --to %s does not read Mermaid', (command, to) => {
    const { status, stdout, stderr } = piped(MERMAID, command, '-', '--to', to);

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(/^<stdin>:\d+:\d+: error format: /);
  });

  it('names standard input in the usage', () => {
    expect(cartouche('--help').stdout).toContain('reads the diagram from standard input');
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

  it('writes JSON in its fixed form and YAML back without loss', () => {
    expect(cartouche('convert', 'valid.uml.yaml', '--to', 'json')).toEqual({
      status: 0,
      stdout: JSON_FORM,
      stderr: '',
    });

    cartouche('convert', 'valid.uml.yaml', '--to', 'json', '--out', 'copy.uml.json');
    const back = cartouche('convert', 'copy.uml.json', '--to', 'yaml', '--out', 'copy.uml.yaml');

    expect(back).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(read('copy.uml.json')).toBe(JSON_FORM);
    expect(read('copy.uml.yaml')).toBe(VALID);
  });

  it('converts a diagram that has findings', () => {
    const { status, stdout } = cartouche('convert', 'broken.uml.json', '--to', 'yaml');

    expect(status).toBe(0);
    expect(stdout).toContain('from: customer');
  });

  it('takes JSON for export', () => {
    const { status, stdout } = cartouche('export', 'broken.uml.json', '--to', 'svg');

    expect(status).toBe(0);
    expect(stdout).toMatch(/^<svg /);
  });

  it('replaces an existing file only with --force', () => {
    writeFileSync(join(project, 'taken.uml.json'), 'mine');
    const args = ['convert', 'valid.uml.yaml', '--to', 'json', '--out', 'taken.uml.json'];

    expect(cartouche(...args).status).toBe(2);
    expect(read('taken.uml.json')).toBe('mine');
    expect(cartouche(...args, '--force').status).toBe(0);
    expect(read('taken.uml.json')).toBe(JSON_FORM);
  });

  it.each([
    ['convert', 'json', 'valid.uml.yaml'],
    ['export', 'json', 'valid.uml.yaml'],
    ['convert', 'yaml', 'broken.uml.json'],
  ])('%s --to %s never changes the form of a kept file, %s', (command, to, file) => {
    const before = read(file);

    const { status, stderr } = cartouche(command, file, '--to', to, '--out', file, '--force');

    expect(status).toBe(2);
    expect(stderr).toContain(`"${file}" is a name for`);
    expect(read(file)).toBe(before);
  });

  it('exits 1 for an unreadable diagram', () => {
    const { status, stdout, stderr } = cartouche('convert', 'syntax.uml.json', '--to', 'yaml');

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toMatch(/^syntax\.uml\.json:3:10: error format: /);
  });

  it.each([
    ['no --to', ['valid.uml.yaml']],
    ['a target of export', ['valid.uml.yaml', '--to', 'svg']],
    ['an option of export', ['valid.uml.yaml', '--to', 'json', '--theme', 'dark']],
    ['two files', ['valid.uml.yaml', 'info.uml.yaml', '--to', 'json']],
  ])('exits 2 for %s', (_, args) => {
    const { status, stdout, stderr } = cartouche('convert', ...args);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('cartouche convert <file>');
  });
});

describe('the package', () => {
  const specs = fileURLToPath(new URL('../../../docs/specs/', import.meta.url));
  const schemas = readdirSync(specs).filter((file) => file.endsWith('.schema.json'));

  it.each(schemas)('exports %s', (file) => {
    const { resolve } = createRequire(join(project, 'package.json'));
    const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

    expect(read(resolve(`@gravionlabs/cartouche/${file}`))).toEqual(read(join(specs, file)));
  });

  it('has a bin that npm can link and the licenses', () => {
    expect(readFileSync(join(installed, 'dist', 'cli.js'), 'utf8')).toMatch(
      /^#!\/usr\/bin\/env node\n/,
    );
    for (const file of ['LICENSE-APACHE', 'LICENSE-MIT']) {
      expect(readFileSync(join(installed, file), 'utf8')).not.toBe('');
    }
  });

  it('draws a PNG with what an install has', () => {
    const { status, stderr } = cartouche(
      'export',
      'valid.uml.yaml',
      '--to',
      'png',
      '--out',
      'v.png',
    );

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(readFileSync(join(project, 'v.png')).subarray(1, 4).toString()).toBe('PNG');
    expect(readFileSync(join(installed, 'dist', 'fonts', 'LICENSE'), 'utf8')).not.toBe('');
  });

  it('offers its functions to other programs', () => {
    const script = `
      import { openDocument, kindRegistry, lintDocument } from '@gravionlabs/cartouche';
      import { readFileSync } from 'node:fs';
      const text = readFileSync('broken.uml.yaml', 'utf8');
      const { kind, model } = openDocument(text, kindRegistry);
      console.log(kind.serialize(model).split('\\n')[0]);
      console.log(lintDocument(text)[0].code);
    `;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: project,
      encoding: 'utf8',
    });

    expect(output).toBe('kind: class-diagram\nunknown-class\n');
  });

  it('has types that need nothing of the workspace', () => {
    writeFileSync(
      join(project, 'use.ts'),
      `import { lintDocument, classDiagramKind, type ClassDiagram } from '@gravionlabs/cartouche';
export const model: ClassDiagram = classDiagramKind.create('x');
export const line: number | undefined = lintDocument('')[0]?.line;
`,
    );
    writeFileSync(
      join(project, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          module: 'nodenext',
          target: 'es2022',
          types: [],
        },
        files: ['use.ts'],
      }),
    );
    writeFileSync(join(project, 'package.json'), '{ "type": "module" }');
    const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
    const { status, stdout } = spawnSync(process.execPath, [tsc, '-p', '.'], {
      cwd: project,
      encoding: 'utf8',
    });

    expect(stdout).toBe('');
    expect(status).toBe(0);
  });
});

describe('cartouche and a C4 diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/c4-diagram/container.c4.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('shop.c4.yaml', sample));

  it('checks it and places a finding', () => {
    expect(cartouche('lint', 'shop.c4.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.c4.yaml', sample.replace('to: database', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.c4.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.c4\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^flowchart |\nflowchart /],
    ['md', /^# Shop containers\n/],
    ['json', /"kind": "c4-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'shop.c4.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche('convert', 'shop.c4.yaml', '--to', 'json', '--out', 'copy.c4.json');

    expect(cartouche('lint', 'copy.c4.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      cartouche('convert', 'copy.c4.json', '--to', 'yaml', '--out', 'copy.c4.yaml').status,
    ).toBe(0);
    expect(read('copy.c4.yaml')).toBe(cartouche('convert', 'shop.c4.yaml', '--to', 'yaml').stdout);
  });

  it('names its endings in the help and in errors', () => {
    expect(cartouche('--help').stdout).toContain('(*.c4.yaml, *.c4.json)');
    expect(
      cartouche('convert', 'shop.c4.yaml', '--to', 'json', '--out', 'other.yaml').stderr,
    ).toContain('JSON is named *.uml.json, *.er.json, *.c4.json or *.mindmap.json.');
    expect(
      cartouche('convert', 'shop.c4.yaml', '--to', 'yaml', '--out', 'other.json').stderr,
    ).toContain('YAML is named *.uml.yaml, *.er.yaml, *.c4.yaml or *.mindmap.yaml.');
  });

  it('says that it cannot be compared', () => {
    const { status, stderr } = cartouche('diff', 'shop.c4.yaml', 'shop.c4.yaml');

    expect(status).toBe(2);
    expect(stderr).toContain('Diagrams of the kind "c4-diagram" cannot be compared.');
  });
});

describe('cartouche and a deployment diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/deployment-diagram/shop.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('shop.deployment.uml.yaml', sample));

  it('checks it and places a finding', () => {
    expect(cartouche('lint', 'shop.deployment.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.deployment.uml.yaml', sample.replace('to: database', 'to: nothing'));

    const { status, stdout } = cartouche('lint', 'broken.deployment.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.deployment\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^flowchart |\nflowchart /],
    ['md', /\]\(shop\.deployment\.svg\)/],
    ['json', /"kind": "deployment-diagram"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'shop.deployment.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', () => {
    cartouche(
      'convert',
      'shop.deployment.uml.yaml',
      '--to',
      'json',
      '--out',
      'deployment-copy.uml.json',
    );

    expect(cartouche('lint', 'deployment-copy.uml.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      cartouche(
        'convert',
        'deployment-copy.uml.json',
        '--to',
        'yaml',
        '--out',
        'deployment-copy.uml.yaml',
      ).status,
    ).toBe(0);
    expect(read('deployment-copy.uml.yaml')).toBe(
      cartouche('convert', 'shop.deployment.uml.yaml', '--to', 'yaml').stdout,
    );
  });

  it('says that it cannot be compared', () => {
    const { status, stderr } = cartouche(
      'diff',
      'shop.deployment.uml.yaml',
      'shop.deployment.uml.yaml',
    );

    expect(status).toBe(2);
    expect(stderr).toBe(
      'cartouche: Diagrams of the kind "deployment-diagram" cannot be compared.\n',
    );
  });

  it('is exported by the package', async () => {
    const api = await import('../src/index');

    const model = api.parseDeploymentDiagram(sample);

    expect(api.deploymentDiagramKind.id).toBe('deployment-diagram');
    expect(api.validateDeploymentDiagram(model)).toEqual([]);
    expect(api.layoutDeploymentDiagram(model).elements.size).toBeGreaterThan(0);
    expect(api.serializeDeploymentDiagram(model)).toMatch(/^kind: deployment-diagram\n/);
    expect(api.renderDeploymentDiagramMermaid(model)).toMatch(/flowchart /);
    expect(api.renderDeploymentDiagramMarkdown(model, { baseName: 'shop' })).toMatch(/shop\.svg/);
  });

  it('is named in the help', () => {
    expect(cartouche('--help').stdout).toMatch(/deployment diagram \(\*\.uml\.yaml/);
  });
});

describe('cartouche export into a folder', () => {
  let cwd: string;

  beforeAll(() => {
    cwd = mkdtempSync(join(project, 'folder-'));
    const save = (name: string, content: string) => {
      mkdirSync(join(cwd, name, '..'), { recursive: true });
      writeFileSync(join(cwd, name), content);
    };
    save('a/shop.uml.yaml', VALID);
    save('a/bill.uml.json', BROKEN_JSON);
    save('b/shop.uml.yaml', VALID);
    save('b/shop.er.yaml', 'kind: er-diagram\nversion: 1\nname: Shop\nentities: []\n');
    save('b/Shop.uml.yaml', VALID);
    save('bad/syntax.uml.yaml', 'kind: class-diagram\nname: [\n');
  });

  function run(...args: string[]) {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(installed, 'dist', 'cli.js'), 'export', ...args],
      { cwd, encoding: 'utf8' },
    );
    return { status, stdout, stderr };
  }

  const listed = (folder: string) =>
    existsSync(join(cwd, folder)) ? readdirSync(join(cwd, folder)).sort() : undefined;
  const read = (name: string) => readFileSync(join(cwd, name), 'utf8');
  const single = (file: string, ...args: string[]) => run(file, ...args).stdout;
  const quiet = { status: 0, stdout: '', stderr: '' };

  it.each([
    ['svg', '.svg'],
    ['png', '.png'],
    ['mermaid', '.mmd'],
    ['plantuml', '.puml'],
    ['md', '.md'],
    ['json', '.uml.json'],
  ])('writes one file per diagram for --to %s, without their folders', (to, ending) => {
    const out = `made/${to}`;

    expect(run('a/*.uml.*', '--to', to, '--out-dir', out)).toEqual(quiet);
    expect(listed(out)).toEqual([`bill${ending}`, `shop${ending}`]);
  });

  it.each([
    ['svg', '.svg'],
    ['mermaid', '.mmd'],
    ['json', '.uml.json'],
  ])('writes for --to %s what the form with one file writes', (to, ending) => {
    expect(run('a/shop.uml.yaml', '--to', to, '--out-dir', `same/${to}`)).toEqual(quiet);
    expect(read(`same/${to}/shop${ending}`)).toBe(single('a/shop.uml.yaml', '--to', to));
  });

  it('names the picture of a Markdown page after its diagram', () => {
    expect(run('a/shop.uml.yaml', '--to', 'md', '--out-dir', 'page')).toEqual(quiet);
    expect(read('page/shop.md')).toContain('(shop.svg)');
  });

  it('names a JSON copy by the kind, so two kinds of one name fit beside each other', () => {
    expect(run('b/shop.*', '--to', 'json', '--out-dir', 'kinds')).toEqual(quiet);
    expect(listed('kinds')).toEqual(['shop.er.json', 'shop.uml.json']);
  });

  it('takes several files and globs, and one diagram once', () => {
    const args = ['a/shop.uml.yaml', './a/*.yaml', 'a/bill.uml.json', '--to', 'svg'];

    expect(run(...args, '--out-dir', 'several')).toEqual(quiet);
    expect(listed('several')).toEqual(['bill.svg', 'shop.svg']);
  });

  it('names the files by --name, for two themes in one folder that fit the pages', () => {
    const name = ['--name', '{name}-{theme}', '--out-dir', 'themes'];

    expect(run('a/shop.uml.yaml', '--to', 'svg', ...name)).toEqual(quiet);
    expect(run('a/shop.uml.yaml', '--to', 'svg', '--theme', 'dark', ...name)).toEqual(quiet);
    expect(run('a/shop.uml.yaml', '--to', 'md', '--theme', 'dark', ...name)).toEqual(quiet);

    expect(listed('themes')).toEqual(['shop-dark.md', 'shop-dark.svg', 'shop-light.svg']);
    expect(read('themes/shop-dark.md')).toContain('(shop-dark.svg)');
    expect(read('themes/shop-dark.svg')).toBe(
      single('a/shop.uml.yaml', '--to', 'svg', '--theme', 'dark'),
    );
  });

  it.each([
    ['of two kinds', ['b/shop.uml.yaml', 'b/shop.er.yaml']],
    ['of two folders', ['a/shop.uml.yaml', 'b/shop.uml.yaml']],
    ['by the pattern', ['a/shop.uml.yaml', 'a/bill.uml.json', '--name', 'one']],
  ])('writes nothing for two diagrams %s that would get one name', (_, args) => {
    const { status, stdout, stderr } = run(...args, '--to', 'svg', '--out-dir', 'clash');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(`"${args[0]}" and "${args[1]}" would both be written to "`);
    expect(listed('clash')).toBeUndefined();
  });

  it('takes names that differ in case only for one where the file system does', () => {
    const { status } = run(
      'a/shop.uml.yaml',
      'b/Shop.uml.yaml',
      '--to',
      'svg',
      '--out-dir',
      'case',
    );

    expect(status).toBe(process.platform === 'linux' ? 0 : 2);
  });

  it('replaces existing files only with --force, and writes none without it', () => {
    mkdirSync(join(cwd, 'taken'));
    writeFileSync(join(cwd, 'taken', 'shop.svg'), 'mine');
    const args = ['a/*.uml.*', '--to', 'svg', '--out-dir', 'taken'];

    const refused = run(...args);

    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('shop.svg" exists; --force replaces it.');
    expect(listed('taken')).toEqual(['shop.svg']);
    expect(read('taken/shop.svg')).toBe('mine');
    expect(run(...args, '--force')).toEqual(quiet);
    expect(read('taken/shop.svg')).toMatch(/^<svg /);
  });

  it('reports a diagram that cannot be read like lint and writes the others', () => {
    const { status, stdout, stderr } = run(
      'bad/syntax.uml.yaml',
      'a/shop.uml.yaml',
      '--to',
      'svg',
      '--out-dir',
      'partly',
    );

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(/^bad\/syntax\.uml\.yaml:[23]:\d+: error format: [^\n]*\n$/);
    expect(listed('partly')).toEqual(['shop.svg']);
  });

  it('makes no folder when no diagram can be read', () => {
    expect(run('bad/*', '--to', 'svg', '--out-dir', 'none').status).toBe(1);
    expect(listed('none')).toBeUndefined();
  });

  it.each([
    [
      '--out with several files',
      ['a/shop.uml.yaml', 'a/bill.uml.json', '--out', 'x.svg'],
      'one file',
    ],
    ['--out with a glob', ['a/*', '--out', 'x.svg'], 'Cannot read'],
    ['--out with --out-dir', ['a/*', '--out', 'x.svg', '--out-dir', 'x'], 'does not go with'],
    ['--name without --out-dir', ['a/shop.uml.yaml', '--name', '{name}'], 'needs --out-dir'],
    ['another placeholder', ['a/*', '--name', '{kind}', '--out-dir', 'x'], 'unknown placeholder'],
    ['half a placeholder', ['a/*', '--name', '{name', '--out-dir', 'x'], 'unknown placeholder'],
    ['a slash in the pattern', ['a/*', '--name', 'x/{name}', '--out-dir', 'x'], 'path separator'],
    [
      'a backslash in the pattern',
      ['a/*', '--name', 'x\\{name}', '--out-dir', 'x'],
      'path separator',
    ],
    ['an empty pattern', ['a/*', '--name', '', '--out-dir', 'x'], '--name is empty'],
    ['a glob without a match', ['a/*', '*.nothing', '--out-dir', 'x'], 'No file matches'],
    [
      'a missing file',
      ['a/shop.uml.yaml', 'missing.uml.yaml', '--out-dir', 'x'],
      'No file matches',
    ],
    ['standard input', ['-', '--out-dir', 'x'], 'Standard input has no name'],
    ['no file', ['--out-dir', 'x'], 'No file.'],
    ['an empty folder name', ['a/*', '--out-dir', ''], 'names no folder'],
    ['a file as folder', ['a/shop.uml.yaml', '--out-dir', 'a/bill.uml.json'], 'Cannot write'],
  ])('exits 2 for %s and writes nothing', (_, args, message) => {
    const before = readdirSync(cwd);

    const { status, stdout, stderr } = run(...args, '--to', 'svg');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(message);
    expect(readdirSync(cwd)).toEqual(before);
    expect(listed('x')).toBeUndefined();
  });
});

describe('cartouche export --check', () => {
  let cwd: string;

  beforeAll(() => {
    cwd = mkdtempSync(join(project, 'check-'));
    writeFileSync(join(cwd, 'shop.uml.yaml'), VALID);
    writeFileSync(join(cwd, 'bill.uml.json'), BROKEN_JSON);
    writeFileSync(join(cwd, 'syntax.uml.yaml'), 'kind: class-diagram\nname: [\n');
  });

  function run(args: string[], input?: string) {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(installed, 'dist', 'cli.js'), 'export', ...args],
      { cwd, encoding: 'utf8', input },
    );
    return { status, stdout, stderr };
  }

  const read = (name: string) => readFileSync(join(cwd, name), 'utf8');
  const save = (name: string, content: string) => writeFileSync(join(cwd, name), content);
  const quiet = { status: 0, stdout: '', stderr: '' };
  const outdated = (...lines: string[]) => ({
    status: 1,
    stdout: lines.map((text) => `${text}\n`).join(''),
    stderr: '',
  });

  const targets = [
    ['svg', '.svg'],
    ['mermaid', '.mmd'],
    ['md', '.md'],
    ['json', '.uml.json'],
  ] as const;

  it.each(targets)('compares one file of --to %s and writes nothing', (to, ending) => {
    const out = `one-${to}${ending}`;
    const args = ['shop.uml.yaml', '--to', to, '--out', out];
    const before = readdirSync(cwd);

    expect(run([...args, '--check'])).toEqual(outdated(`${out}: missing`));
    expect(readdirSync(cwd)).toEqual(before);

    expect(run(args)).toEqual(quiet);
    expect(run([...args, '--check'])).toEqual(quiet);

    const changed = `${read(out)} `;
    save(out, changed);
    expect(run([...args, '--check'])).toEqual(outdated(`${out}: differs`));
    expect(read(out)).toBe(changed);
  });

  it('takes a file with CRLF line ends for the same', () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out', 'crlf.svg'];
    expect(run(args)).toEqual(quiet);
    expect(read('crlf.svg')).toContain('\n');
    save('crlf.svg', read('crlf.svg').replaceAll('\n', '\r\n'));

    expect(run([...args, '--check'])).toEqual(quiet);
  });

  it('compares what the theme gives', () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out', 'theme.svg'];
    expect(run(args)).toEqual(quiet);

    expect(run([...args, '--theme', 'dark', '--check'])).toEqual(outdated('theme.svg: differs'));
  });

  it('reads the diagram from standard input', () => {
    const args = ['-', '--to', 'svg', '--out', 'stdin.svg'];
    expect(run(args, VALID)).toEqual(quiet);

    expect(run([...args, '--check'], VALID)).toEqual(quiet);
  });

  it.each(targets)('names every outdated file of --out-dir for --to %s', (to, ending) => {
    const folder = `many-${to}`;
    const args = ['shop.uml.yaml', 'bill.uml.json', '--to', to, '--out-dir', folder];
    const bill = join(folder, `bill${ending}`);
    const shop = join(folder, `shop${ending}`);

    expect(run([...args, '--check'])).toEqual(outdated(`${shop}: missing`, `${bill}: missing`));
    expect(existsSync(join(cwd, folder))).toBe(false);

    expect(run(args)).toEqual(quiet);
    expect(run([...args, '--check'])).toEqual(quiet);

    save(shop, 'old');
    rmSync(join(cwd, bill));
    expect(run([...args, '--check'])).toEqual(outdated(`${shop}: differs`, `${bill}: missing`));
    expect(read(shop)).toBe('old');
    expect(existsSync(join(cwd, bill))).toBe(false);
  });

  it('compares the files that --name names', () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out-dir', 'named', '--name', '{name}-{theme}'];
    expect(run(args)).toEqual(quiet);

    expect(run([...args, '--check'])).toEqual(quiet);
    expect(run([...args, '--theme', 'dark', '--check'])).toEqual(
      outdated(`${join('named', 'shop-dark.svg')}: missing`),
    );
  });

  it('exits 1 for a diagram that cannot be read, also when the other files are up to date', () => {
    const args = ['--to', 'svg', '--out-dir', 'partly'];
    expect(run(['shop.uml.yaml', ...args])).toEqual(quiet);

    const { status, stdout, stderr } = run([
      'syntax.uml.yaml',
      'shop.uml.yaml',
      ...args,
      '--check',
    ]);

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(/^syntax\.uml\.yaml:[23]:\d+: error format: /);
  });

  it('exits 1 for one diagram that cannot be read', () => {
    const { status, stdout, stderr } = run([
      'syntax.uml.yaml',
      '--to',
      'svg',
      '--out',
      'syntax.svg',
      '--check',
    ]);

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toContain('error format');
  });

  it.each([
    ['neither --out nor --out-dir', ['--to', 'svg'], 'needs --out or --out-dir'],
    ['--force', ['--to', 'svg', '--out', 'x.svg', '--force'], '"--force" does not go with --check'],
    ['PNG with --out', ['--to', 'png', '--out', 'x.png'], 'does not compare PNG'],
    ['PNG with --out-dir', ['--to', 'png', '--out-dir', 'x'], 'does not compare PNG'],
    ['an output that cannot be read', ['--to', 'svg', '--out', '.'], 'Cannot read "."'],
  ])('exits 2 for %s', (_, args, message) => {
    const before = readdirSync(cwd);

    const { status, stdout, stderr } = run(['shop.uml.yaml', ...args, '--check']);

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(message);
    expect(readdirSync(cwd)).toEqual(before);
  });

  it('is an option of export only', () => {
    const { status, stderr } = spawnSync(
      process.execPath,
      [join(installed, 'dist', 'cli.js'), 'convert', 'shop.uml.yaml', '--to', 'json', '--check'],
      { cwd, encoding: 'utf8' },
    );

    expect(status).toBe(2);
    expect(stderr).toContain('"convert" has no option "--check".');
  });
});

describe('cartouche and a mind map', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/mindmap/launch.mindmap.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('launch.mindmap.yaml', sample));

  it('checks it and places a finding', () => {
    expect(cartouche('lint', 'launch.mindmap.yaml')).toEqual({ status: 0, stdout: '', stderr: '' });
    save('twice.mindmap.yaml', sample.replace('id: support', 'id: site'));

    const { status, stdout } = cartouche('lint', 'twice.mindmap.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^twice\.mindmap\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^mindmap\n/],
    ['md', /^# Product launch\n/],
    ['json', /"kind": "mindmap"/],
  ])('exports %s', (to, expected) => {
    const { status, stdout } = cartouche('export', 'launch.mindmap.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it.each([
    ['svg', 'launch.svg'],
    ['png', 'launch.png'],
    ['mermaid', 'launch.mmd'],
    ['md', 'launch.md'],
    ['json', 'launch.mindmap.json'],
  ])('writes %s into a folder as %s', (to, name) => {
    const out = `maps-${to}`;

    expect(cartouche('export', 'launch.mindmap.yaml', '--to', to, '--out-dir', out).status).toBe(0);
    expect(readdirSync(join(project, out))).toEqual([name]);
  });

  it('converts to JSON and back without loss', () => {
    cartouche('convert', 'launch.mindmap.yaml', '--to', 'json', '--out', 'copy.mindmap.json');

    expect(cartouche('lint', 'copy.mindmap.json')).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(
      cartouche('convert', 'copy.mindmap.json', '--to', 'yaml', '--out', 'copy.mindmap.yaml')
        .status,
    ).toBe(0);
    expect(read('copy.mindmap.yaml')).toBe(sample);
  });

  it('names its endings in the help and in errors', () => {
    expect(cartouche('--help').stdout).toContain('(*.mindmap.yaml, *.mindmap.json)');
    expect(
      cartouche('convert', 'launch.mindmap.yaml', '--to', 'json', '--out', 'other.yaml').stderr,
    ).toContain('or *.mindmap.json.');
    expect(
      cartouche('convert', 'launch.mindmap.yaml', '--to', 'yaml', '--out', 'other.json').stderr,
    ).toContain('or *.mindmap.yaml.');
  });

  it('says that it cannot be compared', () => {
    const { status, stderr } = cartouche('diff', 'launch.mindmap.yaml', 'launch.mindmap.yaml');

    expect(status).toBe(2);
    expect(stderr).toContain('Diagrams of the kind "mindmap" cannot be compared.');
  });
});

describe('cartouche export --to plantuml', () => {
  const repository = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

  it.each([
    ['class', 'samples/observer.uml.yaml'],
    ['sequence', 'samples/sign-in.uml.yaml'],
    ['state', 'testdata/state-diagram/order.uml.yaml'],
    ['activity', 'testdata/activity-diagram/order.uml.yaml'],
    ['component', 'testdata/component-diagram/shop.uml.yaml'],
    ['use case', 'testdata/use-case-diagram/shop.uml.yaml'],
    ['entity-relationship', 'samples/shop.er.yaml'],
  ])('writes the PlantUML of a %s diagram', (_, path) => {
    const { status, stdout, stderr } = cartouche('export', repository(path), '--to', 'plantuml');

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatch(/^@startuml\b[\s\S]*\n@enduml\n$/);
  });

  it.each([
    ['deployment-diagram', 'testdata/deployment-diagram/shop.uml.yaml'],
    ['c4-diagram', 'testdata/c4-diagram/container.c4.yaml'],
    ['mindmap', 'testdata/mindmap/launch.mindmap.yaml'],
  ])('says that a %s has none, exits 1 and writes nothing', (kind, path) => {
    const result = cartouche('export', repository(path), '--to', 'plantuml', '--out', 'no.puml');

    expect(result).toEqual({
      status: 1,
      stdout: '',
      stderr: `cartouche: A ${kind} has no export to "plantuml".\n`,
    });
    expect(existsSync(join(project, 'no.puml'))).toBe(false);
  });

  it('writes the other diagrams into the folder when one has none', () => {
    const none = repository('testdata/mindmap/launch.mindmap.yaml');

    const { status, stderr } = cartouche(
      'export',
      'valid.uml.yaml',
      none,
      '--to',
      'plantuml',
      '--out-dir',
      'some-plantuml',
    );

    expect(status).toBe(1);
    expect(stderr).toBe(`cartouche: ${none}: A mindmap has no export to "plantuml".\n`);
    expect(readdirSync(join(project, 'some-plantuml'))).toEqual(['valid.puml']);
  });

  it('is named in the help', () => {
    expect(cartouche('--help').stdout).toContain('svg|png|mermaid|plantuml|md|json');
  });
});
