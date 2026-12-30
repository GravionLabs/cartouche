// `lint`, the options of every command, and standard input, without a process.

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { lintDocument } from '../src/lint';
import { call } from './command-run';

// The renderer and its fonts are in the built package only; what is written is what these tests ask.
vi.mock('../src/png', () => ({
  renderPng: () => Promise.resolve({ content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) }),
}));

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

describe('cartouche lint', () => {
  it('says nothing about a file without findings and exits 0', async () => {
    expect(await cartouche('lint', 'valid.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('prints a finding with file and line and exits 1', async () => {
    const { status, stdout } = await cartouche('lint', 'broken.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toBe(
      'broken.uml.yaml:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
    );
  });

  it('checks JSON and places its findings', async () => {
    const { status, stdout } = await cartouche('lint', 'broken.uml.json');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.uml\.json:13:15: error unknown-class: /);
  });

  it('places a syntax error of JSON', async () => {
    const { status, stdout } = await cartouche('lint', 'syntax.uml.json');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^syntax\.uml\.json:3:10: error format: Not valid JSON: /);
  });

  it('exits 0 when the findings are no errors', async () => {
    const { status, stdout } = await cartouche('lint', 'info.uml.yaml');

    expect(status).toBe(0);
    expect(stdout).toBe(
      'info.uml.yaml:8:5: info empty-package: The package "Empty" has no classes\n',
    );
  });

  it('prints JSON', async () => {
    const { status, stdout } = await cartouche('lint', '--format', 'json', 'broken.uml.yaml');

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

  it('prints an empty list as JSON when there is nothing to say', async () => {
    const { status, stdout } = await cartouche('lint', '--format=json', 'valid.uml.yaml');

    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual({ findings: [] });
  });

  it('prints an error as a workflow command of GitHub Actions and exits 1', async () => {
    expect(await cartouche('lint', '--format', 'github', 'broken.uml.yaml')).toEqual({
      status: 1,
      stdout:
        '::error file=broken.uml.yaml,line=10,col=11,title=unknown-class::The relation "places" refers to the unknown class "customer" in "from"\n',
      stderr: '',
    });
  });

  it('prints an info as a notice and a warning as a warning, and exits 0', async () => {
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

    const { status, stdout } = await cartouche('lint', '--format=github', 'warning.uml.yaml');

    expect(status).toBe(0);
    expect(stdout).toMatch(
      /^::warning file=warning\.uml\.yaml,line=15,col=16,title=navigable-without-association::/m,
    );
    expect(stdout).toMatch(
      /^::notice file=warning\.uml\.yaml,line=\d+,col=\d+,title=empty-package::/m,
    );
  });

  it('escapes the file and the message of a workflow command', async () => {
    // Not a ":" in the name, which Windows does not take.
    const file = '100%,a.uml.yaml';
    writeFileSync(
      join(project, file),
      `${VALID}packages:\n  - id: empty\n    name: "50%0A: a, b\\r\\nc"\n`,
    );

    const { stdout } = await cartouche('lint', '--format', 'github', file);

    expect(stdout).toBe(
      '::notice file=100%25%2Ca.uml.yaml,line=8,col=5,title=empty-package::The package "50%250A: a, b%0D%0Ac" has no classes\n',
    );
  });

  it('prints nothing for GitHub Actions when there is nothing to say', async () => {
    expect(await cartouche('lint', '--format', 'github', 'valid.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('exits 2 on wrong use also with --format github', async () => {
    const { status, stdout, stderr } = await cartouche(
      'lint',
      '--format',
      'github',
      'missing.uml.yaml',
    );

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('No file matches "missing.uml.yaml"');
  });

  it('reports a file of an unknown kind as an error that names it', async () => {
    const { status, stdout } = await cartouche('lint', 'unknown.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^unknown\.uml\.yaml:2:7: error format: Unknown kind "flow-chart"\./);
  });

  it('reports a syntax error with its line', async () => {
    const { status, stdout } = await cartouche('lint', 'syntax.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^syntax\.uml\.yaml:[23]:\d+: error format: /);
  });

  it('expands globs and checks a file once', async () => {
    const { status, stdout } = await cartouche('lint', '*o*.uml.yaml', 'broken.uml.yaml');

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
  ])('exits 2 for %s', async (_, args) => {
    const { status, stdout, stderr } = await cartouche(...args);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('Usage: cartouche lint');
  });

  it.each([
    ['by its path', 'links/dangling.uml.yaml'],
    ['by a glob', 'links/*.yaml'],
  ])('exits 2 for a broken symlink named %s', async (_, pattern) => {
    const { status, stdout, stderr } = await cartouche('lint', 'broken.uml.yaml', pattern);

    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('cartouche: Cannot read "links/dangling.uml.yaml": ENOENT');
  });

  it('prints the version of its package for --version', async () => {
    expect(await cartouche('--version')).toEqual({
      status: 0,
      stdout: '0.0.0\n',
      stderr: '',
    });
  });

  it('prints its usage for --help', async () => {
    const { status, stdout } = await cartouche('--help');

    expect(status).toBe(0);
    expect(stdout).toContain('Usage: cartouche lint');
  });
});

describe('cartouche with standard input', () => {
  const MERMAID = 'classDiagram\n  class Order\n';

  function piped(input: string, ...args: string[]) {
    return call(args, { cwd: project, input });
  }

  it('lint - names the text <stdin> in its findings', async () => {
    expect(await piped(VALID, 'lint', '-')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(await piped(BROKEN, 'lint', '-')).toEqual({
      status: 1,
      stdout:
        '<stdin>:10:11: error unknown-class: The relation "places" refers to the unknown class "customer" in "from"\n',
      stderr: '',
    });
    expect(
      JSON.parse((await piped(BROKEN_JSON, 'lint', '--format', 'json', '-')).stdout),
    ).toMatchObject({
      findings: [{ file: '<stdin>', line: 13, code: 'unknown-class' }],
    });
    expect((await piped(INFO, 'lint', '-')).status).toBe(0);
  });

  it('lint - reports an empty input and stands next to files, once', async () => {
    expect(await piped('', 'lint', '-')).toMatchObject({
      status: 1,
      stdout: expect.stringMatching(/^<stdin>:1:1: error format: /),
    });

    const { status, stdout } = await piped(BROKEN, 'lint', 'info.uml.yaml', '-', '-');

    expect(status).toBe(1);
    expect(stdout.trimEnd().split('\n')).toEqual([
      expect.stringMatching(/^info\.uml\.yaml:/),
      expect.stringMatching(/^<stdin>:10:11: /),
    ]);
  });

  it('lint reads a file named "-" by its path or a glob, not standard input', async () => {
    const folder = mkdtempSync(join(project, 'dash-'));
    writeFileSync(join(folder, '-'), BROKEN);
    const name = folder.slice(project.length + 1);

    for (const pattern of [`${name}/*`, `${name}/-`]) {
      expect((await piped(VALID, 'lint', pattern)).stdout).toMatch(/error unknown-class/);
    }
    const { stdout } = await call(['lint', '*'], { cwd: folder, input: VALID });
    expect(stdout).toMatch(/^\.\/-:10:11: error unknown-class/);
  });

  it.each(['svg', 'mermaid', 'json'])('export - --to %s writes what the file gives', async (to) => {
    const fromFile = await cartouche('export', 'valid.uml.yaml', '--to', to);

    expect(fromFile.status).toBe(0);
    expect(await piped(VALID, 'export', '-', '--to', to)).toEqual(fromFile);
  });

  it('export - --to png writes a PNG', async () => {
    const result = await piped(VALID, 'export', '-', '--to', 'png', '--out', 'piped.png');

    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(project, 'piped.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('export - --to md names its picture after --out', async () => {
    const result = await piped(VALID, 'export', '-', '--to', 'md', '--out', 'piped.md');

    expect(result).toEqual({ status: 0, stdout: '', stderr: '' });
    expect(readFileSync(join(project, 'piped.md'), 'utf8')).toContain('piped.svg');
  });

  it('export - --to md needs --out', async () => {
    const { status, stdout, stderr } = await piped(VALID, 'export', '-', '--to', 'md');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain('needs --out');
  });

  it('convert - writes both forms', async () => {
    const json = await piped(VALID, 'convert', '-', '--to', 'json');

    expect(json).toEqual(await cartouche('convert', 'valid.uml.yaml', '--to', 'json'));
    expect(await piped(json.stdout, 'convert', '-', '--to', 'yaml')).toEqual({
      status: 0,
      stdout: VALID,
      stderr: '',
    });
  });

  it.each([
    ['convert', 'yaml'],
    ['convert', 'json'],
    ['export', 'svg'],
  ])('%s - --to %s does not read Mermaid', async (command, to) => {
    const { status, stdout, stderr } = await piped(MERMAID, command, '-', '--to', to);

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(/^<stdin>:\d+:\d+: error format: /);
  });

  it('names standard input in the usage', async () => {
    expect((await cartouche('--help')).stdout).toContain('reads the diagram from standard input');
  });
});

describe('cartouche without the renderers', () => {
  it('lints without loading them', async () => {
    vi.resetModules();
    const loaded: string[] = [];
    vi.doMock('../src/export', () => (loaded.push('export'), {}));
    vi.doMock('../src/png', () => (loaded.push('png'), {}));
    const { call: fresh } = await import('./command-run');

    const { status } = await fresh(['lint', 'valid.uml.yaml'], { cwd: project });

    expect({ status, loaded }).toEqual({ status: 0, loaded: [] });
    vi.doUnmock('../src/export');
    vi.doUnmock('../src/png');
  });
});

describe('cartouche lint with a reference to a file', () => {
  const sequence = (...files: string[]): string =>
    [
      'kind: sequence-diagram',
      'version: 1',
      'name: Order',
      'participants:',
      '  - id: shop',
      '    name: Shop',
      '    kind: participant',
      'messages:',
      ...files.flatMap((file, i) => [
        `  - id: ref${i}`,
        '    ref: Payment',
        '    over:',
        '      - shop',
        `    file: ${JSON.stringify(file)}`,
      ]),
      '',
    ].join('\n');

  /** A file of a folder of its own, `refs/diagrams` being the one of the checked files. */
  const put = (path: string, content: string): void =>
    writeFileSync(join(project, 'refs', path), content);
  /** Lints a diagram whose one reference names the file, from above its folder. */
  const lintFor = (file: string) => {
    put('diagrams/checked.uml.yaml', sequence(file));
    return cartouche('lint', 'refs/diagrams/checked.uml.yaml');
  };
  const quiet = { status: 0, stdout: '', stderr: '' };
  const warning = (code: string, message: string) => ({
    status: 0,
    stdout: `refs/diagrams/checked.uml.yaml:9:5: warning ${code}: ${message}\n`,
    stderr: '',
  });

  beforeAll(() => {
    mkdirSync(join(project, 'refs', 'diagrams', 'folder'), { recursive: true });
    put('diagrams/pay.uml.yaml', sequence());
    put('above.uml.yaml', sequence());
    put('diagrams/class.uml.yaml', VALID);
    put('diagrams/secret.txt', 'password: hunter2\n');
    put('diagrams/syntax.uml.yaml', 'kind: sequence-diagram\nname: [hunter2\n');
    put('diagrams/empty.uml.yaml', '');
    // Only where the command runs, not beside the checked file.
    writeFileSync(join(project, 'elsewhere.uml.yaml'), sequence());
  });

  it.each(['pay.uml.yaml', './pay.uml.yaml', '../above.uml.yaml', '../diagrams/pay.uml.yaml'])(
    'accepts the sequence diagram %s, from the folder of the checked file',
    async (file) => {
      expect(await lintFor(file)).toEqual(quiet);
    },
  );

  it.each([
    'missing.uml.yaml',
    'elsewhere.uml.yaml',
    '../missing.uml.yaml',
    'pay.uml.yaml/below.uml.yaml',
  ])('warns at the line of the reference that %s does not exist', async (file) => {
    expect(await lintFor(file)).toEqual(
      warning('file-not-found', `The file "${file}" of the reference "ref0" does not exist`),
    );
  });

  // The whole line is compared, so nothing of the content is in it.
  it.each(['class.uml.yaml', 'secret.txt', 'syntax.uml.yaml', 'empty.uml.yaml', 'folder'])(
    'warns that %s is no sequence diagram, and says nothing of what is in it',
    async (file) => {
      expect(await lintFor(file)).toEqual(
        warning(
          'file-not-a-sequence-diagram',
          `The file "${file}" of the reference "ref0" is not a sequence diagram`,
        ),
      );
    },
  );

  it('reads a file up to the size limit of a diagram and says nothing of a larger one', async () => {
    const start = `${VALID}#`;
    put('diagrams/limit.uml.yaml', start.padEnd(5_000_000, 'x'));
    put('diagrams/large.uml.yaml', start.padEnd(5_000_001, 'x'));

    expect((await lintFor('limit.uml.yaml')).stdout).toContain('file-not-a-sequence-diagram');
    expect(await lintFor('large.uml.yaml')).toEqual(quiet);
  });

  // Windows has no such mode, and root reads every file.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'says nothing of a file that may not be read',
    async () => {
      put('diagrams/locked.uml.yaml', VALID);
      chmodSync(join(project, 'refs/diagrams/locked.uml.yaml'), 0o000);

      expect(await lintFor('locked.uml.yaml')).toEqual(quiet);
    },
  );

  it('only says of a path that is not relative that it is not', async () => {
    const { stdout } = await lintFor('/nowhere/missing.uml.yaml');

    expect(stdout.match(/file-[a-z-]+/g)).toEqual(['file-not-relative']);
  });

  it('says nothing for a diagram from standard input', async () => {
    const input = sequence('missing.uml.yaml');

    expect(await call(['lint', '-'], { cwd: project, input })).toEqual(quiet);
  });

  it('is checked by lintDocument only when it is told what stands at the path', () => {
    const text = sequence('a.uml.yaml');

    expect(lintDocument(text)).toEqual([]);
    expect(lintDocument(text, undefined, () => ({ found: false }))).toEqual([
      expect.objectContaining({ line: 9, column: 5, code: 'file-not-found', elementId: 'ref0' }),
    ]);
  });

  it('counts the warnings for --max-warnings', async () => {
    put('diagrams/two.uml.yaml', sequence('missing.uml.yaml', 'class.uml.yaml'));

    const { status, stderr } = await cartouche(
      'lint',
      '--max-warnings=1',
      'refs/diagrams/two.uml.yaml',
    );

    expect(status).toBe(1);
    expect(stderr).toBe('cartouche: 2 warnings, 1 allowed.\n');
  });
});

describe('cartouche lint --max-warnings', () => {
  /** One warning and no error: a dependency that is navigable without an association. */
  const WARNING = `${VALID}relations:
  - id: parts
    kind: dependency
    from: order
    to: order
    navigable: to
`;

  beforeAll(() => {
    writeFileSync(join(project, 'warn-a.uml.yaml'), WARNING);
    writeFileSync(join(project, 'warn-b.uml.yaml'), WARNING);
  });

  it('exits 0 with warnings when the option is not given', async () => {
    expect(await cartouche('lint', 'warn-a.uml.yaml')).toMatchObject({ status: 0, stderr: '' });
  });

  it('exits 0 when the warnings are at the limit', async () => {
    expect(await cartouche('lint', '--max-warnings', '1', 'warn-a.uml.yaml')).toMatchObject({
      status: 0,
      stderr: '',
    });
  });

  it('exits 1 and says how many there are and how many are allowed when over the limit', async () => {
    const { status, stdout, stderr } = await cartouche(
      'lint',
      '--max-warnings=0',
      'warn-a.uml.yaml',
    );

    expect(status).toBe(1);
    expect(stdout).toMatch(/^warn-a\.uml\.yaml:\d+:\d+: warning navigable-without-association: /m);
    expect(stderr).toBe('cartouche: 1 warning, 0 allowed.\n');
  });

  it('counts the warnings of all files together', async () => {
    const { status, stderr } = await cartouche(
      'lint',
      '--max-warnings',
      '1',
      'warn-a.uml.yaml',
      'warn-b.uml.yaml',
    );

    expect(status).toBe(1);
    expect(stderr).toBe('cartouche: 2 warnings, 1 allowed.\n');
  });

  it('does not count infos', async () => {
    expect(await cartouche('lint', '--max-warnings', '0', 'info.uml.yaml')).toEqual({
      status: 0,
      stdout: 'info.uml.yaml:8:5: info empty-package: The package "Empty" has no classes\n',
      stderr: '',
    });
  });

  it('keeps the exit code 1 of an error and prints the same findings as before', async () => {
    const plain = await cartouche('lint', '--format', 'json', 'broken.uml.yaml');
    const limited = await cartouche(
      'lint',
      '--format',
      'json',
      '--max-warnings',
      '0',
      'broken.uml.yaml',
    );

    expect(limited.status).toBe(1);
    expect(limited.stdout).toBe(plain.stdout);
  });

  it('prints the same JSON findings when the limit is what failed', async () => {
    const plain = await cartouche('lint', '--format', 'json', 'warn-a.uml.yaml');
    const limited = await cartouche(
      'lint',
      '--format',
      'json',
      '--max-warnings',
      '0',
      'warn-a.uml.yaml',
    );

    expect(limited.status).toBe(1);
    expect(limited.stdout).toBe(plain.stdout);
  });

  it.each(['-1', 'x', '1.5', '+1', '01', '', ' 1'])(
    'is wrong use for the value "%s"',
    async (value) => {
      const { status, stdout, stderr } = await cartouche(
        'lint',
        `--max-warnings=${value}`,
        'warn-a.uml.yaml',
      );

      expect(status).toBe(2);
      expect(stdout).toBe('');
      expect(stderr).toContain(`"--max-warnings" is a whole number from 0, not "${value}".`);
    },
  );

  it('is wrong use without a value', async () => {
    expect((await cartouche('lint', '--max-warnings')).status).toBe(2);
  });
});
