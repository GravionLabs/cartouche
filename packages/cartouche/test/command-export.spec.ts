// `export` into a folder, with `--check` and as PlantUML, and the PNG refusals, without a process.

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
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderPng } from '../src/png';
import { call } from './command-run';

// The renderer and its fonts are in the built package only; what is written is what these tests ask.
// It reduces a picture asked for more than 4 to 4, as the limit of the side does for a large one.
vi.mock('../src/png', () => ({
  renderPng: vi.fn<
    (
      svg: string,
      scale?: number,
    ) => Promise<{ content: Uint8Array; reduced?: { to: number; asked: number } }>
  >((_svg, scale = 2) =>
    Promise.resolve(
      scale > 4
        ? { content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), reduced: { to: 4, asked: scale } }
        : { content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
    ),
  ),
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
    return call(['export', ...args], { cwd });
  }

  const listed = (folder: string) =>
    existsSync(join(cwd, folder)) ? readdirSync(join(cwd, folder)).sort() : undefined;
  const read = (name: string) => readFileSync(join(cwd, name), 'utf8');
  const single = async (file: string, ...args: string[]) => (await run(file, ...args)).stdout;
  const quiet = { status: 0, stdout: '', stderr: '' };

  it.each([
    ['svg', '.svg'],
    ['png', '.png'],
    ['mermaid', '.mmd'],
    ['plantuml', '.puml'],
    ['md', '.md'],
    ['json', '.uml.json'],
  ])('writes one file per diagram for --to %s, without their folders', async (to, ending) => {
    const out = `made/${to}`;

    expect(await run('a/*.uml.*', '--to', to, '--out-dir', out)).toEqual(quiet);
    expect(listed(out)).toEqual([`bill${ending}`, `shop${ending}`]);
  });

  it.each([
    ['svg', '.svg'],
    ['mermaid', '.mmd'],
    ['json', '.uml.json'],
  ])('writes for --to %s what the form with one file writes', async (to, ending) => {
    expect(await run('a/shop.uml.yaml', '--to', to, '--out-dir', `same/${to}`)).toEqual(quiet);
    expect(read(`same/${to}/shop${ending}`)).toBe(await single('a/shop.uml.yaml', '--to', to));
  });

  it('leaves the background out with --background none, also for --check', async () => {
    const args = ['a/shop.uml.yaml', '--to', 'svg', '--background', 'none'];

    expect(await run(...args, '--out-dir', 'clear')).toEqual(quiet);
    expect(read('clear/shop.svg')).toBe((await run(...args)).stdout);
    expect(read('clear/shop.svg')).not.toBe(await single('a/shop.uml.yaml', '--to', 'svg'));

    expect(await run(...args, '--out-dir', 'clear', '--check')).toEqual(quiet);
    expect(await run(...args, '--out', 'clear/shop.svg', '--check')).toEqual(quiet);
    expect(
      await run('a/shop.uml.yaml', '--to', 'svg', '--out-dir', 'clear', '--check'),
    ).toMatchObject({ status: 1 });
  });

  it.each<[string, string[], string]>([
    ['another value', ['--to', 'svg', '--background', 'white'], 'Unknown background "white"'],
    ...['mermaid', 'plantuml', 'md', 'json'].map((to): [string, string[], string] => [
      `--to ${to}`,
      ['--to', to, '--background', 'none'],
      '"--background" is for svg and png.',
    ]),
  ])('exits 2 for --background with %s, with --out and --out-dir', async (_, args, message) => {
    for (const where of [
      ['--out', 'wrong.out'],
      ['--out-dir', 'wrong'],
    ]) {
      const { status, stdout, stderr } = await run('a/shop.uml.yaml', ...args, ...where);

      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      expect(stderr).toContain(message);
      expect(existsSync(join(cwd, where[1]!))).toBe(false);
    }
  });

  it.each(['lint', 'convert', 'diff'])('has no --background for %s', async (command) => {
    const { status, stderr } = await cartouche(command, 'x', '--background', 'none');

    expect(status).toBe(2);
    expect(stderr).toContain(`"${command}" has no option "--background".`);
  });

  it('names the picture of a Markdown page after its diagram', async () => {
    expect(await run('a/shop.uml.yaml', '--to', 'md', '--out-dir', 'page')).toEqual(quiet);
    expect(read('page/shop.md')).toContain('(shop.svg)');
  });

  it('names a JSON copy by the kind, so two kinds of one name fit beside each other', async () => {
    expect(await run('b/shop.*', '--to', 'json', '--out-dir', 'kinds')).toEqual(quiet);
    expect(listed('kinds')).toEqual(['shop.er.json', 'shop.uml.json']);
  });

  it('takes several files and globs, and one diagram once', async () => {
    const args = ['a/shop.uml.yaml', './a/*.yaml', 'a/bill.uml.json', '--to', 'svg'];

    expect(await run(...args, '--out-dir', 'several')).toEqual(quiet);
    expect(listed('several')).toEqual(['bill.svg', 'shop.svg']);
  });

  it('names the files by --name, for two themes in one folder that fit the pages', async () => {
    const name = ['--name', '{name}-{theme}', '--out-dir', 'themes'];

    expect(await run('a/shop.uml.yaml', '--to', 'svg', ...name)).toEqual(quiet);
    expect(await run('a/shop.uml.yaml', '--to', 'svg', '--theme', 'dark', ...name)).toEqual(quiet);
    expect(await run('a/shop.uml.yaml', '--to', 'md', '--theme', 'dark', ...name)).toEqual(quiet);

    expect(listed('themes')).toEqual(['shop-dark.md', 'shop-dark.svg', 'shop-light.svg']);
    expect(read('themes/shop-dark.md')).toContain('(shop-dark.svg)');
    expect(read('themes/shop-dark.svg')).toBe(
      await single('a/shop.uml.yaml', '--to', 'svg', '--theme', 'dark'),
    );
  });

  it('names the one picture for both themes "auto", also for --check', async () => {
    const args = ['a/shop.uml.yaml', '--theme', 'auto', '--name', '{name}-{theme}'];
    const svg = [...args, '--to', 'svg', '--out-dir', 'both'];

    expect(await run(...svg)).toEqual(quiet);
    expect(await run(...args, '--to', 'md', '--out-dir', 'both')).toEqual(quiet);

    expect(listed('both')).toEqual(['shop-auto.md', 'shop-auto.svg']);
    expect(read('both/shop-auto.md')).toContain('(shop-auto.svg)');
    expect(read('both/shop-auto.svg')).toContain('prefers-color-scheme');
    expect(await run(...svg, '--check')).toEqual(quiet);
  });

  it('exits 2 for --theme auto with png, with --out and --out-dir', async () => {
    for (const where of ['--out', '--out-dir']) {
      const args = ['--to', 'png', '--theme', 'auto', where, 'wrong-theme'];
      const { status, stdout, stderr } = await run('a/shop.uml.yaml', ...args);

      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      expect(stderr).toContain('"--theme auto" is not for png, whose colors cannot follow');
      expect(existsSync(join(cwd, 'wrong-theme'))).toBe(false);
    }
  });

  it.each([
    ['of two kinds', ['b/shop.uml.yaml', 'b/shop.er.yaml']],
    ['of two folders', ['a/shop.uml.yaml', 'b/shop.uml.yaml']],
    ['by the pattern', ['a/shop.uml.yaml', 'a/bill.uml.json', '--name', 'one']],
  ])('writes nothing for two diagrams %s that would get one name', async (_, args) => {
    const { status, stdout, stderr } = await run(...args, '--to', 'svg', '--out-dir', 'clash');

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(`"${args[0]}" and "${args[1]}" would both be written to "`);
    expect(listed('clash')).toBeUndefined();
  });

  it('takes names that differ in case only for one where the file system does', async () => {
    const { status } = await run(
      'a/shop.uml.yaml',
      'b/Shop.uml.yaml',
      '--to',
      'svg',
      '--out-dir',
      'case',
    );

    expect(status).toBe(process.platform === 'linux' ? 0 : 2);
  });

  it('replaces existing files only with --force, and writes none without it', async () => {
    mkdirSync(join(cwd, 'taken'));
    writeFileSync(join(cwd, 'taken', 'shop.svg'), 'mine');
    const args = ['a/*.uml.*', '--to', 'svg', '--out-dir', 'taken'];

    const refused = await run(...args);

    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('shop.svg" exists; --force replaces it.');
    expect(listed('taken')).toEqual(['shop.svg']);
    expect(read('taken/shop.svg')).toBe('mine');
    expect(await run(...args, '--force')).toEqual(quiet);
    expect(read('taken/shop.svg')).toMatch(/^<svg /);
  });

  it('reports a diagram that cannot be read like lint and writes the others', async () => {
    const { status, stdout, stderr } = await run(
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

  it('makes no folder when no diagram can be read', async () => {
    expect((await run('bad/*', '--to', 'svg', '--out-dir', 'none')).status).toBe(1);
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
  ])('exits 2 for %s and writes nothing', async (_, args, message) => {
    const before = readdirSync(cwd);

    const { status, stdout, stderr } = await run(...args, '--to', 'svg');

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
    return call(['export', ...args], { cwd, input });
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

  it.each(targets)('compares one file of --to %s and writes nothing', async (to, ending) => {
    const out = `one-${to}${ending}`;
    const args = ['shop.uml.yaml', '--to', to, '--out', out];
    const before = readdirSync(cwd);

    expect(await run([...args, '--check'])).toEqual(outdated(`${out}: missing`));
    expect(readdirSync(cwd)).toEqual(before);

    expect(await run(args)).toEqual(quiet);
    expect(await run([...args, '--check'])).toEqual(quiet);

    const changed = `${read(out)} `;
    save(out, changed);
    expect(await run([...args, '--check'])).toEqual(outdated(`${out}: differs`));
    expect(read(out)).toBe(changed);
  });

  it('takes a file with CRLF line ends for the same', async () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out', 'crlf.svg'];
    expect(await run(args)).toEqual(quiet);
    expect(read('crlf.svg')).toContain('\n');
    save('crlf.svg', read('crlf.svg').replaceAll('\n', '\r\n'));

    expect(await run([...args, '--check'])).toEqual(quiet);
  });

  it('compares what the theme gives', async () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out', 'theme.svg'];
    expect(await run(args)).toEqual(quiet);

    expect(await run([...args, '--theme', 'dark', '--check'])).toEqual(
      outdated('theme.svg: differs'),
    );
  });

  it('reads the diagram from standard input', async () => {
    const args = ['-', '--to', 'svg', '--out', 'stdin.svg'];
    expect(await run(args, VALID)).toEqual(quiet);

    expect(await run([...args, '--check'], VALID)).toEqual(quiet);
  });

  it.each(targets)('names every outdated file of --out-dir for --to %s', async (to, ending) => {
    const folder = `many-${to}`;
    const args = ['shop.uml.yaml', 'bill.uml.json', '--to', to, '--out-dir', folder];
    const bill = join(folder, `bill${ending}`);
    const shop = join(folder, `shop${ending}`);

    expect(await run([...args, '--check'])).toEqual(
      outdated(`${shop}: missing`, `${bill}: missing`),
    );
    expect(existsSync(join(cwd, folder))).toBe(false);

    expect(await run(args)).toEqual(quiet);
    expect(await run([...args, '--check'])).toEqual(quiet);

    save(shop, 'old');
    rmSync(join(cwd, bill));
    expect(await run([...args, '--check'])).toEqual(
      outdated(`${shop}: differs`, `${bill}: missing`),
    );
    expect(read(shop)).toBe('old');
    expect(existsSync(join(cwd, bill))).toBe(false);
  });

  it('compares the files that --name names', async () => {
    const args = ['shop.uml.yaml', '--to', 'svg', '--out-dir', 'named', '--name', '{name}-{theme}'];
    expect(await run(args)).toEqual(quiet);

    expect(await run([...args, '--check'])).toEqual(quiet);
    expect(await run([...args, '--theme', 'dark', '--check'])).toEqual(
      outdated(`${join('named', 'shop-dark.svg')}: missing`),
    );
  });

  it('exits 1 for a diagram that cannot be read, also when the other files are up to date', async () => {
    const args = ['--to', 'svg', '--out-dir', 'partly'];
    expect(await run(['shop.uml.yaml', ...args])).toEqual(quiet);

    const { status, stdout, stderr } = await run([
      'syntax.uml.yaml',
      'shop.uml.yaml',
      ...args,
      '--check',
    ]);

    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).toMatch(/^syntax\.uml\.yaml:[23]:\d+: error format: /);
  });

  it('exits 1 for one diagram that cannot be read', async () => {
    const { status, stdout, stderr } = await run([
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
  ])('exits 2 for %s', async (_, args, message) => {
    const before = readdirSync(cwd);

    const { status, stdout, stderr } = await run(['shop.uml.yaml', ...args, '--check']);

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(message);
    expect(readdirSync(cwd)).toEqual(before);
  });

  it('is an option of export only', async () => {
    const { status, stderr } = await call(['convert', 'shop.uml.yaml', '--to', 'json', '--check'], {
      cwd,
    });

    expect(status).toBe(2);
    expect(stderr).toContain('"convert" has no option "--check".');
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
    ['deployment', 'testdata/deployment-diagram/shop.uml.yaml'],
    ['entity-relationship', 'samples/shop.er.yaml'],
    ['C4', 'testdata/c4-diagram/container.c4.yaml'],
    ['mindmap', 'testdata/mindmap/launch.mindmap.yaml'],
  ])('writes the PlantUML of a %s diagram', async (_, path) => {
    const { status, stdout, stderr } = await cartouche(
      'export',
      repository(path),
      '--to',
      'plantuml',
    );

    expect({ status, stderr }).toEqual({ status: 0, stderr: '' });
    expect(stdout).toMatch(/^@start(uml|mindmap)\n[\s\S]*\n@end\1\n$/);
  });

  it('writes a deployment diagram with --out-dir and checks it', async () => {
    const path = repository('testdata/deployment-diagram/shop.uml.yaml');
    const args = ['export', path, '--to', 'plantuml', '--out-dir', 'deployment-plantuml'];
    const file = join(project, 'deployment-plantuml', 'shop.puml');

    expect((await cartouche(...args)).status).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('node "Database server" as ');
    expect((await cartouche(...args, '--check')).status).toBe(0);

    writeFileSync(file, '@startuml\n@enduml\n');
    const stale = await cartouche(...args, '--check');
    expect(stale.status).toBe(1);
    expect(`${stale.stdout}${stale.stderr}`).toContain('shop.puml');
  });

  it('is named in the help', async () => {
    expect((await cartouche('--help')).stdout).toContain('svg|png|mermaid|plantuml|md|json');
  });
});

describe('cartouche and a PNG', () => {
  it.each([
    ['export', ['export', 'valid.uml.yaml', '--to', 'png']],
    ['diff', ['diff', 'valid.uml.yaml', 'info.uml.yaml', '--to', 'png']],
  ])('%s does not write it to a terminal', async (_, args) => {
    const { status, stdout, stderr } = await call(args, { cwd: project, terminal: true });

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain('A PNG is not text');
  });
});

describe('cartouche export --scale', () => {
  beforeEach(() => {
    vi.mocked(renderPng).mockClear();
  });

  const scalesAsked = () => vi.mocked(renderPng).mock.calls.map(([, scale]) => scale);

  it('draws the PNG at the scale asked for, and at two without it', async () => {
    expect((await cartouche('export', 'valid.uml.yaml', '--to', 'png')).status).toBe(0);
    expect(
      (await cartouche('export', 'valid.uml.yaml', '--to', 'png', '--scale', '0.5')).status,
    ).toBe(0);

    expect(scalesAsked()).toEqual([2, 0.5]);
  });

  it('accepts the limits of the scale', async () => {
    expect(
      (await cartouche('export', 'valid.uml.yaml', '--to', 'png', '--scale', '8')).status,
    ).toBe(0);
    expect(
      (await cartouche('export', 'valid.uml.yaml', '--to', 'png', '--scale', '0.5')).status,
    ).toBe(0);

    expect(scalesAsked()).toEqual([8, 0.5]);
  });

  it.each(['0.4', '8.5', '0', '-1', 'x', '', 'Infinity'])(
    'exits 2 for the scale %j',
    async (scale) => {
      const { status, stdout, stderr } = await cartouche(
        'export',
        'valid.uml.yaml',
        '--to',
        'png',
        `--scale=${scale}`,
      );

      expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
      expect(stderr).toContain(`"--scale ${scale}" is not a number from 0.5 to 8.`);
      expect(scalesAsked()).toEqual([]);
    },
  );

  it.each(['svg', 'mermaid', 'json'])('exits 2 with --to %s', async (to) => {
    const { status, stdout, stderr } = await cartouche(
      'export',
      'valid.uml.yaml',
      '--to',
      to,
      '--scale',
      '2',
    );

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain(`"--scale" does not go with --to ${to}; it is for png.`);
  });

  it('is an option of export only', async () => {
    const { status, stderr } = await call(
      ['diff', 'valid.uml.yaml', 'info.uml.yaml', '--to', 'svg', '--scale', '2'],
      { cwd: project },
    );

    expect(status).toBe(2);
    expect(stderr).toContain('"diff" has no option "--scale".');
  });

  it('reports a PNG reduced by the limit with the scale asked for', async () => {
    const { status, stdout, stderr } = await cartouche(
      'export',
      'valid.uml.yaml',
      '--to',
      'png',
      '--scale',
      '8',
    );

    expect({ status, stdout }).toEqual({ status: 0, stdout: expect.any(String) });
    expect(stderr).toBe(
      'cartouche: The PNG is reduced to 4.00 times the size of the SVG instead of 8, to stay within 16384 px per side.\n',
    );
  });

  it('writes a PNG at the scale asked for into a folder', async () => {
    const cwd = mkdtempSync(join(project, 'scale-'));
    writeFileSync(join(cwd, 'shop.uml.yaml'), VALID);

    const { status } = await call(
      ['export', 'shop.uml.yaml', '--to', 'png', '--out-dir', 'pics', '--scale', '3'],
      { cwd },
    );

    expect(status).toBe(0);
    expect(existsSync(join(cwd, 'pics', 'shop.png'))).toBe(true);
    expect(scalesAsked()).toEqual([3]);
  });
});
