// Each command with each kind of diagram, without a process.

import {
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
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

describe('cartouche and a state diagram', () => {
  const sample = readFileSync(
    fileURLToPath(new URL('../../../testdata/state-diagram/order.uml.yaml', import.meta.url)),
    'utf8',
  );
  const save = (name: string, content: string) => writeFileSync(join(project, name), content);
  const read = (name: string) => readFileSync(join(project, name), 'utf8');

  beforeAll(() => save('order.state.uml.yaml', sample));

  it('checks it and places a finding', async () => {
    const sampled = await cartouche('lint', 'order.state.uml.yaml');
    expect(sampled).toMatchObject({ status: 0, stderr: '' });
    // The sample leaves the initial state inside "Open" out: a warning, which is no error.
    expect(sampled.stdout).toMatch(
      /^order\.state\.uml\.yaml:\d+:\d+: warning missing-initial-state: /,
    );
    save('broken.state.uml.yaml', sample.replace('to: paid', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.state.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.state\.uml\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /stateDiagram-v2/],
    ['md', /!\[[^\]]*\]\(order\.state\.svg\)/],
    ['json', /"kind": "state-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'order.state.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche(
      'convert',
      'order.state.uml.yaml',
      '--to',
      'json',
      '--out',
      'state-copy.uml.json',
    );

    expect(
      (
        await cartouche(
          'convert',
          'state-copy.uml.json',
          '--to',
          'yaml',
          '--out',
          'state-copy.uml.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('state-copy.uml.yaml')).toBe(
      (await cartouche('convert', 'order.state.uml.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('finds no difference between it and itself', async () => {
    expect(await cartouche('diff', 'order.state.uml.yaml', 'order.state.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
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

  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'order.activity.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.activity.uml.yaml', sample.replace('to: check', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.activity.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.activity\.uml\.yaml:\d+:\d+: error unknown-node: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(order\.activity\.svg\)/],
    ['json', /"kind": "activity-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'order.activity.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche(
      'convert',
      'order.activity.uml.yaml',
      '--to',
      'json',
      '--out',
      'activity-copy.uml.json',
    );

    expect(
      (
        await cartouche(
          'convert',
          'activity-copy.uml.json',
          '--to',
          'yaml',
          '--out',
          'activity-copy.uml.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('activity-copy.uml.yaml')).toBe(
      (await cartouche('convert', 'order.activity.uml.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('says what changed in it', async () => {
    save('changed.activity.uml.yaml', sample.replace('name: Pack goods', 'name: Pack'));

    expect(
      await cartouche('diff', 'order.activity.uml.yaml', 'changed.activity.uml.yaml'),
    ).toMatchObject({
      status: 1,
      stdout: 'changed node "Pack": name "Pack goods" → "Pack"\n',
      stderr: '',
    });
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

  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'shop.component.uml.yaml')).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.component.uml.yaml', sample.replace('to: store', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.component.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.component\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(shop\.component\.svg\)/],
    ['json', /"kind": "component-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'shop.component.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche(
      'convert',
      'shop.component.uml.yaml',
      '--to',
      'json',
      '--out',
      'component-copy.uml.json',
    );

    expect(
      (
        await cartouche(
          'convert',
          'component-copy.uml.json',
          '--to',
          'yaml',
          '--out',
          'component-copy.uml.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('component-copy.uml.yaml')).toBe(
      (await cartouche('convert', 'shop.component.uml.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('finds no difference between it and itself', async () => {
    expect(
      await cartouche('diff', 'shop.component.uml.yaml', 'shop.component.uml.yaml'),
    ).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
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

  it('checks it and places a finding', async () => {
    // The sample has a use case that nobody takes part in, which is only a warning.
    const checked = await cartouche('lint', 'shop.use-case.uml.yaml');
    expect(checked).toMatchObject({ status: 0, stderr: '' });
    expect(checked.stdout).toMatch(/^shop\.use-case\.uml\.yaml:\d+:\d+: warning unused-use-case: /);
    save('broken.use-case.uml.yaml', sample.replace('to: pay', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.use-case.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.use-case\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /flowchart/],
    ['md', /\]\(shop\.use-case\.svg\)/],
    ['json', /"kind": "use-case-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'shop.use-case.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche(
      'convert',
      'shop.use-case.uml.yaml',
      '--to',
      'json',
      '--out',
      'use-case-copy.uml.json',
    );

    expect(
      (
        await cartouche(
          'convert',
          'use-case-copy.uml.json',
          '--to',
          'yaml',
          '--out',
          'use-case-copy.uml.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('use-case-copy.uml.yaml')).toBe(
      (await cartouche('convert', 'shop.use-case.uml.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('compares it with itself', async () => {
    expect(
      await cartouche('diff', 'shop.use-case.uml.yaml', 'shop.use-case.uml.yaml'),
    ).toMatchObject({
      status: 0,
      stdout: '',
      stderr: '',
    });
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

  it('checks it, also by a glob and as JSON', async () => {
    expect(await cartouche('lint', 'er/*.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      (await cartouche('convert', 'er/shop.er.yaml', '--to', 'json', '--out', 'er/shop.er.json'))
        .status,
    ).toBe(0);
    expect(await cartouche('lint', 'er/*.er.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('places a finding', async () => {
    save('broken.er.yaml', sample.replace('to: order-line', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.er.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.er\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /erDiagram/],
    ['md', /!\[[^\]]*\]\(shop\.svg\)/],
    ['json', /"kind": "er-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'er/shop.er.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts its JSON copy back without loss', async () => {
    await cartouche(
      'convert',
      'er/shop.er.yaml',
      '--to',
      'json',
      '--out',
      'copy.er.json',
      '--force',
    );

    expect(
      (await cartouche('convert', 'copy.er.json', '--to', 'yaml', '--out', 'copy.er.yaml')).status,
    ).toBe(0);
    expect(read('copy.er.yaml')).toBe(
      (await cartouche('convert', 'er/shop.er.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('compares it with another state', async () => {
    save('new.er.yaml', sample.replace('label: places', 'label: makes'));

    expect(await cartouche('diff', 'er/shop.er.yaml', 'er/shop.er.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(await cartouche('diff', 'er/shop.er.yaml', 'new.er.yaml')).toEqual({
      status: 1,
      stdout: 'changed relationship "makes": label "places" → "makes"\n',
      stderr: '',
    });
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

  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'shop.c4.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.c4.yaml', sample.replace('to: database', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.c4.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.c4\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^flowchart |\nflowchart /],
    ['md', /^# Shop containers\n/],
    ['json', /"kind": "c4-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'shop.c4.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche('convert', 'shop.c4.yaml', '--to', 'json', '--out', 'copy.c4.json');

    expect(await cartouche('lint', 'copy.c4.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      (await cartouche('convert', 'copy.c4.json', '--to', 'yaml', '--out', 'copy.c4.yaml')).status,
    ).toBe(0);
    expect(read('copy.c4.yaml')).toBe(
      (await cartouche('convert', 'shop.c4.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('names its endings in the help and in errors', async () => {
    expect((await cartouche('--help')).stdout).toContain('(*.c4.yaml, *.c4.json)');
    expect(
      (await cartouche('convert', 'shop.c4.yaml', '--to', 'json', '--out', 'other.yaml')).stderr,
    ).toContain(
      'JSON is named *.uml.json, *.er.json, *.c4.json, *.mindmap.json, *.flow.json or *.dfd.json.',
    );
    expect(
      (await cartouche('convert', 'shop.c4.yaml', '--to', 'yaml', '--out', 'other.json')).stderr,
    ).toContain(
      'YAML is named *.uml.yaml, *.er.yaml, *.c4.yaml, *.mindmap.yaml, *.flow.yaml or *.dfd.yaml.',
    );
  });

  it('says and draws what changed', async () => {
    save('new.c4.yaml', sample.replace('name: Database\n', 'name: Storage\n'));
    const files = ['shop.c4.yaml', 'new.c4.yaml'] as const;

    const words = await cartouche('diff', ...files);
    const data = await cartouche('diff', ...files, '--format', 'json');
    const svg = await cartouche('diff', ...files, '--to', 'svg');
    const png = await cartouche('diff', ...files, '--to', 'png', '--out', 'c4.png');

    expect(words).toMatchObject({ status: 1, stderr: '' });
    expect(words.stdout).toContain('name "Database" → "Storage"');
    expect(JSON.parse(data.stdout)).toMatchObject({ kind: 'c4-diagram' });
    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
  });

  it('exits 0 without a difference', async () => {
    expect(await cartouche('diff', 'shop.c4.yaml', 'shop.c4.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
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

  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'shop.deployment.uml.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('broken.deployment.uml.yaml', sample.replace('to: database', 'to: nothing'));

    const { status, stdout } = await cartouche('lint', 'broken.deployment.uml.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^broken\.deployment\.uml\.yaml:\d+:\d+: error unknown-element: /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^flowchart |\nflowchart /],
    ['md', /\]\(shop\.deployment\.svg\)/],
    ['json', /"kind": "deployment-diagram"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'shop.deployment.uml.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche(
      'convert',
      'shop.deployment.uml.yaml',
      '--to',
      'json',
      '--out',
      'deployment-copy.uml.json',
    );

    expect(await cartouche('lint', 'deployment-copy.uml.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      (
        await cartouche(
          'convert',
          'deployment-copy.uml.json',
          '--to',
          'yaml',
          '--out',
          'deployment-copy.uml.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('deployment-copy.uml.yaml')).toBe(
      (await cartouche('convert', 'shop.deployment.uml.yaml', '--to', 'yaml')).stdout,
    );
  });

  it('says and draws what changed', async () => {
    save('new.deployment.uml.yaml', sample.replace('name: Database', 'name: Storage'));
    const files = ['shop.deployment.uml.yaml', 'new.deployment.uml.yaml'] as const;

    const words = await cartouche('diff', ...files);
    const data = await cartouche('diff', ...files, '--format', 'json');
    const svg = await cartouche('diff', ...files, '--to', 'svg');
    const png = await cartouche('diff', ...files, '--to', 'png', '--out', 'deployment.png');

    expect(words).toMatchObject({ status: 1, stderr: '' });
    expect(words.stdout).toContain('name "Database server" → "Storage server"');
    expect(JSON.parse(data.stdout)).toMatchObject({ kind: 'deployment-diagram' });
    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
  });

  it('exits 0 without a difference', async () => {
    expect(await cartouche('diff', 'shop.deployment.uml.yaml', 'shop.deployment.uml.yaml')).toEqual(
      { status: 0, stdout: '', stderr: '' },
    );
  });

  it('is named in the help', async () => {
    expect((await cartouche('--help')).stdout).toMatch(/deployment diagram \(\*\.uml\.yaml/);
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

  it('checks it and places a finding', async () => {
    expect(await cartouche('lint', 'launch.mindmap.yaml')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    save('twice.mindmap.yaml', sample.replace('id: support', 'id: site'));

    const { status, stdout } = await cartouche('lint', 'twice.mindmap.yaml');

    expect(status).toBe(1);
    expect(stdout).toMatch(/^twice\.mindmap\.yaml:\d+:\d+: error /);
  });

  it.each([
    ['svg', /^<svg /],
    ['mermaid', /^mindmap\n/],
    ['plantuml', /^@startmindmap\n/],
    ['md', /^# Product launch\n/],
    ['json', /"kind": "mindmap"/],
  ])('exports %s', async (to, expected) => {
    const { status, stdout } = await cartouche('export', 'launch.mindmap.yaml', '--to', to);

    expect(status).toBe(0);
    expect(stdout).toMatch(expected);
  });

  it('checks the PlantUML in a folder and names it when it differs', async () => {
    const args = ['export', 'launch.mindmap.yaml', '--to', 'plantuml', '--out-dir', 'maps-check'];

    expect((await cartouche(...args)).status).toBe(0);
    expect((await cartouche(...args, '--check')).status).toBe(0);

    save('maps-check/launch.puml', '@startmindmap\n@endmindmap\n');
    const stale = await cartouche(...args, '--check');
    expect(stale.status).toBe(1);
    expect(`${stale.stdout}${stale.stderr}`).toContain('launch.puml');
  });

  it.each([
    ['svg', 'launch.svg'],
    ['png', 'launch.png'],
    ['mermaid', 'launch.mmd'],
    ['plantuml', 'launch.puml'],
    ['md', 'launch.md'],
    ['json', 'launch.mindmap.json'],
  ])('writes %s into a folder as %s', async (to, name) => {
    const out = `maps-${to}`;

    expect(
      (await cartouche('export', 'launch.mindmap.yaml', '--to', to, '--out-dir', out)).status,
    ).toBe(0);
    expect(readdirSync(join(project, out))).toEqual([name]);
  });

  it('converts to JSON and back without loss', async () => {
    await cartouche('convert', 'launch.mindmap.yaml', '--to', 'json', '--out', 'copy.mindmap.json');

    expect(await cartouche('lint', 'copy.mindmap.json')).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(
      (
        await cartouche(
          'convert',
          'copy.mindmap.json',
          '--to',
          'yaml',
          '--out',
          'copy.mindmap.yaml',
        )
      ).status,
    ).toBe(0);
    expect(read('copy.mindmap.yaml')).toBe(sample);
  });

  it('names its endings in the help and in errors', async () => {
    expect((await cartouche('--help')).stdout).toContain('(*.mindmap.yaml, *.mindmap.json)');
    expect(
      (await cartouche('convert', 'launch.mindmap.yaml', '--to', 'json', '--out', 'other.yaml'))
        .stderr,
    ).toContain('*.flow.json or *.dfd.json.');
    expect(
      (await cartouche('convert', 'launch.mindmap.yaml', '--to', 'yaml', '--out', 'other.json'))
        .stderr,
    ).toContain('*.flow.yaml or *.dfd.yaml.');
  });

  it('says what changed between two of them and draws it', async () => {
    save('renamed.mindmap.yaml', sample.replace('text: Website', 'text: Landing page'));

    expect(await cartouche('diff', 'launch.mindmap.yaml', 'renamed.mindmap.yaml')).toEqual({
      status: 1,
      stdout: 'changed topic "Landing page": text "Website" → "Landing page"\n',
      stderr: '',
    });
    const { status, stdout } = await cartouche(
      'diff',
      'launch.mindmap.yaml',
      'renamed.mindmap.yaml',
      '--to',
      'svg',
    );
    expect(status).toBe(1);
    expect(stdout).toContain('class="mark-changed"');
  });
});
