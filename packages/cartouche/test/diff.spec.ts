// `cartouche diff` of the built command: its words, its data and its exit codes.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

const OLD = `kind: class-diagram
version: 1
name: Shop
classes:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
`;
const NEW = `${OLD.replace('x: 0', 'x: 40')}  - id: invoice
    name: Invoice
`;
const ACTIVITY = `kind: activity-diagram
version: 1
name: Ship
lanes:
  - { id: sales, name: Sales }
  - { id: store, name: Store }
nodes:
  - { id: pack, name: Pack, lane: sales }
`;
const STATE = `kind: state-diagram
version: 1
name: Order
states:
  - { id: open, name: Open }
  - { id: paid, name: Paid, position: { x: 0, y: 0 } }
transitions: []
`;
const USE_CASE = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - { id: shop, type: system, name: Shop }
  - { id: browse, name: Browse, parent: shop }
  - { id: pay, name: Pay, position: { x: 0, y: 0 } }
relations: []
`;
const COMPONENT = `kind: component-diagram
version: 1
name: Shop
elements:
  - { id: back, type: package, name: Backend }
  - { id: cart, name: Cart, position: { x: 0, y: 0 } }
relations: []
`;
const ER = `kind: er-diagram
version: 1
name: Shop
entities:
  - id: order
    name: Order
    position: { x: 0, y: 0 }
    attributes:
      - { name: total, type: integer }
  - id: customer
    name: Customer
    attributes: []
relationships:
  - { id: places, from: customer, to: order, cardinality: { from: one, to: many } }
`;
const SEQUENCE = 'kind: sequence-diagram\nversion: 1\nname: Order\n';

let folder: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'cartouche-diff-'));
  writeFileSync(join(folder, 'old.uml.yaml'), OLD);
  writeFileSync(join(folder, 'new.uml.yaml'), NEW);
  writeFileSync(join(folder, 'sequence.uml.yaml'), SEQUENCE);
  writeFileSync(join(folder, 'old.activity.uml.yaml'), ACTIVITY);
  writeFileSync(
    join(folder, 'new.activity.uml.yaml'),
    ACTIVITY.replace('lane: sales', 'lane: store'),
  );
  writeFileSync(join(folder, 'old.state.uml.yaml'), STATE);
  writeFileSync(
    join(folder, 'new.state.uml.yaml'),
    STATE.replace('name: Paid,', 'name: Paid, parent: open,').replace('x: 0', 'x: 40'),
  );
  writeFileSync(join(folder, 'old.use-case.uml.yaml'), USE_CASE);
  writeFileSync(
    join(folder, 'new.use-case.uml.yaml'),
    USE_CASE.replace('name: Pay,', 'name: Pay, parent: shop,').replace('x: 0', 'x: 40'),
  );
  writeFileSync(join(folder, 'old.component.uml.yaml'), COMPONENT);
  writeFileSync(
    join(folder, 'new.component.uml.yaml'),
    COMPONENT.replace('name: Cart,', 'name: Cart, parent: back,').replace('x: 0', 'x: 40'),
  );
  writeFileSync(join(folder, 'old.er.yaml'), ER);
  writeFileSync(
    join(folder, 'new.er.yaml'),
    ER.replace('type: integer', 'type: money')
      .replace('to: many', 'to: zero-or-many')
      .replace('x: 0', 'x: 40'),
  );
  writeFileSync(join(folder, 'broken.uml.yaml'), 'kind: class-diagram\nname: [\n');
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

function diff(args: readonly string[], input?: string) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, 'diff', ...args], {
    cwd: folder,
    encoding: 'utf8',
    input,
  });
  return { status, stdout, stderr };
}

describe('cartouche diff', () => {
  it('says nothing about equal diagrams and exits 0', () => {
    expect(diff(['old.uml.yaml', 'old.uml.yaml'])).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('says what changed, counts the positions and exits 1', () => {
    expect(diff(['old.uml.yaml', 'new.uml.yaml'])).toEqual({
      status: 1,
      stdout: 'added class "Invoice"\n1 position changed\n',
      stderr: '',
    });
  });

  it('lists the positions with --positions', () => {
    const { stdout } = diff(['old.uml.yaml', 'new.uml.yaml', '--positions']);

    expect(stdout).toBe(
      'added class "Invoice"\nchanged class "Order": position {"x":0,"y":0} → {"x":40,"y":0}\n',
    );
  });

  it('exits 0 for a difference with --exit-zero', () => {
    expect(diff(['old.uml.yaml', 'new.uml.yaml', '--exit-zero']).status).toBe(0);
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff(['old.uml.yaml', 'new.uml.yaml', '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'class-diagram',
      changes: [{ change: 'added', element: 'class', name: 'Invoice', id: 'invoice' }],
      positionsChanged: 1,
    });
  });

  it('reads a diagram from standard input, as from git show', () => {
    expect(diff(['-', 'new.uml.yaml'], OLD)).toMatchObject({
      status: 1,
      stderr: '',
    });
    expect(diff(['new.uml.yaml', '-'], NEW)).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
  });

  it('exits 2 for two diagrams of different kinds', () => {
    const { status, stdout, stderr } = diff(['old.uml.yaml', 'sequence.uml.yaml']);

    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain('is a class diagram and "sequence.uml.yaml" a sequence diagram');
  });

  it('exits 2 for an unreadable diagram, with its place', () => {
    const { status, stderr } = diff(['broken.uml.yaml', 'new.uml.yaml', '--exit-zero']);

    expect(status).toBe(2);
    expect(stderr).toMatch(/^broken\.uml\.yaml:\d+:\d+: error format: /);
  });

  it.each([
    [['old.uml.yaml']],
    [['old.uml.yaml', 'missing.uml.yaml']],
    [['-', '-']],
    [['old.uml.yaml', 'new.uml.yaml', '--format', 'xml']],
    [['old.uml.yaml', 'new.uml.yaml', '--force']],
    [['old.uml.yaml', 'new.uml.yaml', '--theme', 'dark']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'mermaid']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'svg', '--format', 'json']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'svg', '--positions']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'svg', '--theme', 'blue']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'png', '--theme', 'auto', '--out', 'auto.png']],
    [['old.uml.yaml', 'new.uml.yaml', '--to', 'svg', '--out', 'old.uml.yaml']],
    [['old.uml.yaml', 'sequence.uml.yaml', '--to', 'svg']],
    [['broken.uml.yaml', 'new.uml.yaml', '--to', 'svg']],
  ])('exits 2 for %j', (args) => {
    expect(diff(args).status).toBe(2);
  });
});

describe('cartouche diff --to', () => {
  const written = (file: string) => readFileSync(join(folder, file));

  it('draws the changes and exits 1', () => {
    const { status, stdout, stderr } = diff(['old.uml.yaml', 'new.uml.yaml', '--to', 'svg']);

    expect({ status, stderr }).toEqual({ status: 1, stderr: '' });
    expect(stdout).toMatch(/^<svg /);
    expect(stdout).toContain('class="mark-added"');
    expect(stdout).toContain('added class &quot;Invoice&quot;');
  });

  it('draws the marks in the colors of both themes with --theme auto', () => {
    const args = ['old.uml.yaml', 'new.uml.yaml', '--to', 'svg', '--theme', 'auto'];

    expect(diff(args).stdout).toContain('{fill:#56c271}');
  });

  it('writes a PNG to --out, in the dark theme, and exits 0 with --exit-zero', () => {
    const args = ['old.uml.yaml', 'new.uml.yaml', '--to', 'png', '--out', 'changes.png'];

    expect(diff([...args, '--theme', 'dark', '--exit-zero'])).toEqual({
      status: 0,
      stdout: '',
      stderr: '',
    });
    expect(written('changes.png').subarray(1, 4).toString()).toBe('PNG');
  });

  it('writes the plain diagram and exits 0 without a difference', () => {
    const { status, stdout } = diff(['old.uml.yaml', 'old.uml.yaml', '--to', 'svg']);
    const plain = spawnSync(process.execPath, [cli, 'export', 'old.uml.yaml', '--to', 'svg'], {
      cwd: folder,
      encoding: 'utf8',
    });

    expect(status).toBe(0);
    expect(stdout).toBe(plain.stdout);
  });
});

describe('cartouche diff of activity diagrams', () => {
  const files = ['old.activity.uml.yaml', 'new.activity.uml.yaml'];

  it('says what changed in words and exits 1', () => {
    expect(diff(files)).toEqual({
      status: 1,
      stdout: 'changed node "Pack": lane "sales" → "store"\n',
      stderr: '',
    });
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff([...files, '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'activity-diagram',
      changes: [
        {
          change: 'changed',
          element: 'node',
          name: 'Pack',
          id: 'pack',
          fields: [{ field: 'lane', old: 'sales', new: 'store' }],
        },
      ],
      positionsChanged: 0,
    });
  });

  it('draws the changes as SVG and PNG', () => {
    const svg = diff([...files, '--to', 'svg']);
    const png = diff([...files, '--to', 'png', '--out', 'activity.png']);

    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'activity.png')).subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('cartouche diff of state diagrams', () => {
  const files = ['old.state.uml.yaml', 'new.state.uml.yaml'];

  it('says what changed in words, counts the positions and exits 1', () => {
    expect(diff(files)).toEqual({
      status: 1,
      stdout: 'changed state "Paid": parent (none) → "open"\n1 position changed\n',
      stderr: '',
    });
  });

  it('lists the positions with --positions', () => {
    expect(diff([...files, '--positions']).stdout).toBe(
      'changed state "Paid": parent (none) → "open", position {"x":0,"y":0} → {"x":40,"y":0}\n',
    );
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff([...files, '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'state-diagram',
      changes: [
        {
          change: 'changed',
          element: 'state',
          name: 'Paid',
          id: 'paid',
          fields: [{ field: 'parent', old: null, new: 'open' }],
        },
      ],
      positionsChanged: 1,
    });
  });

  it('draws the changes as SVG and PNG', () => {
    const svg = diff([...files, '--to', 'svg']);
    const png = diff([...files, '--to', 'png', '--out', 'state.png']);

    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'state.png')).subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('cartouche diff of component diagrams', () => {
  const files = ['old.component.uml.yaml', 'new.component.uml.yaml'];

  it('says what changed in words, counts the positions and exits 1', () => {
    expect(diff(files)).toEqual({
      status: 1,
      stdout: 'changed component "Cart": parent (none) → "back"\n1 position changed\n',
      stderr: '',
    });
  });

  it('lists the positions with --positions', () => {
    expect(diff([...files, '--positions']).stdout).toBe(
      'changed component "Cart": parent (none) → "back", position {"x":0,"y":0} → {"x":40,"y":0}\n',
    );
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff([...files, '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'component-diagram',
      changes: [
        {
          change: 'changed',
          element: 'component',
          name: 'Cart',
          id: 'cart',
          fields: [{ field: 'parent', old: null, new: 'back' }],
        },
      ],
      positionsChanged: 1,
    });
  });

  it('draws the changes as SVG and PNG', () => {
    const svg = diff([...files, '--to', 'svg']);
    const png = diff([...files, '--to', 'png', '--out', 'component.png']);

    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'component.png')).subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('cartouche diff of use case diagrams', () => {
  const files = ['old.use-case.uml.yaml', 'new.use-case.uml.yaml'];

  it('says what changed in words, counts the positions and exits 1', () => {
    expect(diff(files)).toEqual({
      status: 1,
      stdout: 'changed use case "Pay": parent (none) → "shop"\n1 position changed\n',
      stderr: '',
    });
  });

  it('lists the positions with --positions', () => {
    expect(diff([...files, '--positions']).stdout).toBe(
      'changed use case "Pay": parent (none) → "shop", position {"x":0,"y":0} → {"x":40,"y":0}\n',
    );
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff([...files, '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'use-case-diagram',
      changes: [
        {
          change: 'changed',
          element: 'use case',
          name: 'Pay',
          id: 'pay',
          fields: [{ field: 'parent', old: null, new: 'shop' }],
        },
      ],
      positionsChanged: 1,
    });
  });

  it('draws the changes as SVG and PNG', () => {
    const svg = diff([...files, '--to', 'svg']);
    const png = diff([...files, '--to', 'png', '--out', 'use-case.png']);

    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'use-case.png')).subarray(1, 4).toString()).toBe('PNG');
  });
});

describe('cartouche diff of entity-relationship diagrams', () => {
  const files = ['old.er.yaml', 'new.er.yaml'];

  it('says what changed in words, counts the positions and exits 1', () => {
    expect(diff(files)).toEqual({
      status: 1,
      stdout:
        'changed attribute "Order.total": type "integer" → "money"\n' +
        'changed relationship "Customer → Order": cardinality.to "many" → "zero-or-many"\n' +
        '1 position changed\n',
      stderr: '',
    });
  });

  it('lists the positions with --positions', () => {
    expect(diff([...files, '--positions']).stdout).toContain(
      'changed entity "Order": position {"x":0,"y":0} → {"x":40,"y":0}\n',
    );
  });

  it('gives the same as data with --format json', () => {
    const { status, stdout } = diff([...files, '--format', 'json']);

    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toEqual({
      kind: 'er-diagram',
      changes: [
        {
          change: 'changed',
          element: 'attribute',
          name: 'Order.total',
          id: 'order',
          fields: [{ field: 'type', old: 'integer', new: 'money' }],
        },
        {
          change: 'changed',
          element: 'relationship',
          name: 'Customer → Order',
          id: 'places',
          fields: [{ field: 'cardinality.to', old: 'many', new: 'zero-or-many' }],
        },
      ],
      positionsChanged: 1,
    });
  });

  it('draws the changes as SVG and PNG', () => {
    const svg = diff([...files, '--to', 'svg']);
    const png = diff([...files, '--to', 'png', '--out', 'er.png']);

    expect(svg).toMatchObject({ status: 1, stderr: '' });
    expect(svg.stdout).toContain('class="mark-changed"');
    expect(png).toEqual({ status: 1, stdout: '', stderr: '' });
    expect(readFileSync(join(folder, 'er.png')).subarray(1, 4).toString()).toBe('PNG');
  });
});
