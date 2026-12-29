// @vitest-environment jsdom
// Packages that lie in others, in everything but the layout. Mermaid needs a document to read labels.
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  addPackage,
  changePackage,
  classDiagramKind,
  type ClassDiagram,
  copyClassElements,
  diffClassDiagrams,
  layoutClassDiagram,
  parseClassDiagram,
  pasteClassElements,
  removePackage,
  renderClassDiagramMarkdown,
  renderClassDiagramMermaid,
  renderClassDiagramPlantUml,
  serializeClassDiagram,
  validateClassDiagram,
} from '@gravionlabs/cartouche-uml';
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { describeClassDiagram } from './describe';
import { classDiagramPart } from './part';

const TEXT = `kind: class-diagram
version: 1
name: Shop
packages:
  - id: orders
    name: Orders
    parent: domain
    layer: core
  - id: domain
    name: Domain
  - id: lines
    name: Lines
    parent: orders
  - id: infra
    name: Infra
classes:
  - id: line
    name: Line
    package: lines
  - id: order
    name: Order
    package: orders
  - id: store
    name: Store
    package: infra
`;
const shop = parseClassDiagram(TEXT);

/** Packages with these parents, by their ids; the names are the ids in upper case. */
const packaged = (parents: Record<string, string | undefined>): ClassDiagram => ({
  ...classDiagramKind.create('A'),
  packages: Object.entries(parents).map(([id, parent]) => ({
    id,
    name: id.toUpperCase(),
    ...(parent === undefined ? {} : { parent }),
  })),
});
const withClasses = (diagram: ClassDiagram): ClassDiagram => ({
  ...diagram,
  classes: diagram.packages.map(({ id }) => ({
    id: `in-${id}`,
    name: `In${id}`,
    package: id,
    attributes: [],
    methods: [],
  })),
});
const parentsOf = ({ packages }: ClassDiagram) =>
  Object.fromEntries(packages.map(({ id, parent }) => [id, parent]));
const packagesOf = ({ classes }: ClassDiagram) =>
  Object.fromEntries(classes.map((c) => [c.id, c.package]));
const ids = (elements: readonly { readonly id: string }[]) => elements.map(({ id }) => id);

describe('the parent of a package in the file', () => {
  it('is read and written as it was', () => {
    expect(parentsOf(shop)).toEqual({
      orders: 'domain',
      domain: undefined,
      lines: 'orders',
      infra: undefined,
    });
    expect(serializeClassDiagram(shop)).toBe(TEXT);
  });

  it('is none when it is empty', () => {
    const read = parseClassDiagram(TEXT.replace('parent: domain', 'parent: ""'));

    expect(read.packages[0]).toEqual({ id: 'orders', name: 'Orders', layer: 'core' });
  });

  it('does not move a package in the layout', () => {
    const flat = parseClassDiagram(TEXT.replace(/ +parent: .*\n/g, ''));

    expect(layoutClassDiagram(shop)).toEqual(layoutClassDiagram(flat));
  });
});

describe('the check of packages in packages', () => {
  const found = (diagram: ClassDiagram) =>
    validateClassDiagram(diagram).map(
      ({ severity, code, path }) => `${severity} ${code} ${formatPath(path)}`,
    );

  it('accepts packages in others, also one that holds only packages', () => {
    expect(found(shop)).toEqual([]);
  });

  it('reports an unknown parent, and an empty package inside another', () => {
    expect(found(packaged({ a: undefined, b: 'a', c: 'gone' }))).toEqual([
      'info empty-package packages[1]',
      'error unknown-parent packages[2].parent',
      'info empty-package packages[2]',
    ]);
  });

  it('reports a circle once, at its first package, with the way along it', () => {
    const circle = packaged({ x: 'a', b: 'a', a: 'b' });

    expect(found(withClasses(circle))).toEqual(['error parent-cycle packages[1].parent']);
    expect(validateClassDiagram(circle).find((f) => f.code === 'parent-cycle')!.message).toBe(
      'Packages lie in each other in a circle: B → A → B',
    );
  });

  it('reports a package in itself', () => {
    expect(found(withClasses(packaged({ a: 'a' })))).toEqual([
      'error parent-cycle packages[0].parent',
    ]);
  });
});

describe('edits of packages in packages', () => {
  it('give what lay in a removed package to the package around', () => {
    const next = removePackage(shop, 'orders');

    expect(parentsOf(next)).toEqual({ domain: undefined, lines: 'domain', infra: undefined });
    expect(packagesOf(next)).toEqual({ line: 'lines', order: 'domain', store: 'infra' });
  });

  it('give what lay in a removed package at the top to none', () => {
    const next = removePackage(shop, 'domain');

    expect(next.packages[0]).toEqual({ id: 'orders', name: 'Orders', layer: 'core' });
    expect(packagesOf(next)).toEqual(packagesOf(shop));
  });

  it('do not pass an unknown parent or a circle on', () => {
    const lost = removePackage(withClasses(packaged({ a: 'gone', b: 'a' })), 'a');
    expect(parentsOf(lost)).toEqual({ b: undefined });
    expect(packagesOf(lost)).toEqual({ 'in-a': undefined, 'in-b': 'b' });

    expect(parentsOf(removePackage(packaged({ a: 'b', b: 'a' }), 'a'))).toEqual({ b: undefined });
  });

  it('put a package into another and out again', () => {
    const into = changePackage(shop, 'infra', { parent: 'lines' });
    expect(parentsOf(into)['infra']).toBe('lines');

    expect(changePackage(into, 'infra', { parent: undefined })).toEqual(shop);
  });

  it.each(['gone', 'order', 'domain', 'orders', 'lines'])(
    'do not put a package into %s: unknown, itself or inside it',
    (parent) => {
      expect(changePackage(shop, 'domain', { parent })).toBe(shop);
    },
  );

  it('add a package into one that exists only', () => {
    expect(addPackage(shop, { name: 'New', parent: 'infra' }).packages.at(-1)).toEqual({
      id: 'package-1',
      name: 'New',
      parent: 'infra',
    });
    expect(addPackage(shop, { name: 'New', parent: 'gone' })).toBe(shop);
  });

  it('take no id that a package names as its parent', () => {
    const next = addPackage(packaged({ a: 'package-1' }), { name: 'New' });

    expect(next.packages.at(-1)!.id).toBe('package-2');
  });
});

describe('the comparison of packages in packages', () => {
  it('reports a changed parent, and marks the package in the picture', () => {
    const now = changePackage(changePackage(shop, 'lines', { parent: 'domain' }), 'orders', {
      parent: undefined,
    });

    expect(diffClassDiagrams(shop, now).changes).toEqual([
      {
        change: 'changed',
        element: 'package',
        name: 'Orders',
        id: 'orders',
        fields: [{ field: 'parent', old: 'domain', new: null }],
      },
      {
        change: 'changed',
        element: 'package',
        name: 'Lines',
        id: 'lines',
        fields: [{ field: 'parent', old: 'orders', new: 'domain' }],
      },
    ]);
    expect(classDiagramKind.diffSvg!(shop, now, {})).toMatch(
      /<text[^>]*>Lines<\/text><rect class="mark-changed"/,
    );
  });
});

describe('a selection of packages in packages', () => {
  it('has the packages inside with their classes, and those around', () => {
    const part = classDiagramPart(shop, ['orders'])!;

    expect(ids(part.packages)).toEqual(['orders', 'domain', 'lines']);
    expect(ids(part.classes)).toEqual(['line', 'order']);
  });

  it('has the packages around a class, but not what else lies in them', () => {
    const part = classDiagramPart(shop, ['line'])!;

    expect(ids(part.packages)).toEqual(['orders', 'domain', 'lines']);
    expect(ids(part.classes)).toEqual(['line']);
  });

  it('is copied with the packages inside, without the one around', () => {
    const copy = copyClassElements(shop, ['orders'])!;

    expect(parentsOf(copy)).toEqual({ orders: undefined, lines: 'orders' });
    expect(packagesOf(copy)).toEqual({ line: 'lines', order: 'orders' });
  });

  it('is pasted into the package of its original, with the packages inside in the copy', () => {
    const { diagram } = pasteClassElements(shop, copyClassElements(shop, ['orders'])!);

    expect(diagram.packages.slice(0, 4)).toEqual(shop.packages);
    expect(diagram.packages.slice(4).map(({ id, name, parent }) => [id, name, parent])).toEqual([
      ['package-1', 'Orders', 'domain'],
      ['package-2', 'Lines', 'package-1'],
    ]);
    expect(diagram.classes.slice(3).map((c) => [c.name, c.package])).toEqual([
      ['Line', 'package-2'],
      ['Order', 'package-1'],
    ]);
  });

  it('is pasted into another diagram without a package around, a parent after its child', () => {
    const { diagram } = pasteClassElements(
      classDiagramKind.create('Other'),
      copyClassElements(shop, ['domain'])!,
    );

    expect(parentsOf(diagram)).toEqual({
      'package-1': 'package-2',
      'package-2': undefined,
      'package-3': 'package-1',
    });
  });
});

describe('packages in packages as text', () => {
  /** The lines from the first package to the last line that closes one. */
  const blocks = (text: string) => {
    const lines = text.split('\n');
    return lines.slice(
      lines.findIndex((line) => /^\s*(package|namespace|'|%%)/.test(line)),
      lines.length - [...lines].reverse().findIndex((line) => /^\s*\}$/.test(line)),
    );
  };

  it('nests the namespaces of Mermaid, which reads them', async () => {
    const text = renderClassDiagramMermaid(shop);

    expect(blocks(text)).toEqual([
      '  namespace p1["Domain"] {',
      '    namespace p0["Orders"] {',
      '      namespace p2["Lines"] {',
      '        class c0["Line"]',
      '      }',
      '      class c1["Order"]',
      '    }',
      '  }',
      '  namespace p3["Infra"] {',
      '    class c2["Store"]',
      '  }',
    ]);
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('leaves out a namespace that would hold only empty ones', async () => {
    const text = renderClassDiagramMermaid(packaged({ a: undefined, b: 'a' }));

    expect(text).not.toContain('namespace');
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('writes an unknown parent and a circle flat in Mermaid, with a comment', async () => {
    const text = renderClassDiagramMermaid(withClasses(packaged({ a: 'no\nne', b: 'c', c: 'b' })));

    expect(blocks(text)).toEqual([
      '  %% parent of p0 not shown: no ne',
      '  namespace p0["A"] {',
      '    class c0["Ina"]',
      '  }',
      '  %% parent of p1 not shown: c',
      '  namespace p1["B"] {',
      '    class c1["Inb"]',
      '  }',
      '  %% parent of p2 not shown: b',
      '  namespace p2["C"] {',
      '    class c2["Inc"]',
      '  }',
    ]);
    await expect(mermaid.parse(text)).resolves.toBeTruthy();
  });

  it('nests the packages of PlantUML', () => {
    expect(blocks(renderClassDiagramPlantUml(shop))).toEqual([
      'package "Domain" as p1 {',
      "  ' layer of p0: core",
      '  package "Orders" as p0 {',
      '    package "Lines" as p2 {',
      '      class "Line" as c0',
      '    }',
      '    class "Order" as c1',
      '  }',
      '}',
      'package "Infra" as p3 {',
      '  class "Store" as c2',
      '}',
    ]);
  });

  it('writes an unknown parent and a circle flat in PlantUML, with a comment', () => {
    expect(blocks(renderClassDiagramPlantUml(packaged({ a: 'gone', b: 'b' })))).toEqual([
      "' parent of p0 not shown: gone",
      'package "A" as p0 {',
      '}',
      "' parent of p1 not shown: b",
      'package "B" as p1 {',
      '}',
    ]);
  });

  it('names the package around in Markdown, only when there is one', () => {
    const page = (diagram: ClassDiagram) =>
      renderClassDiagramMarkdown(diagram, { baseName: 'shop' });

    expect(page(packaged({ a: undefined, b: 'a', c: 'go_ne' }))).toContain(
      '## Packages\n\n| Package | Lies in |\n| :-- | :-- |\n| A |  |\n| B | A |\n| C | go\\_ne (unknown) |\n\n## Classes',
    );
    expect(page(packaged({ a: undefined }))).not.toContain('## Packages');
  });

  it('names the package around in the text alternative', () => {
    expect(describeClassDiagram(shop)).toBe(
      '3 classes in 4 packages. The package Lines lies in Orders. The package Orders lies in Domain.',
    );
    expect(
      describeClassDiagram(packaged({ a: undefined, b: 'a', c: 'a', d: 'a', e: 'gone' })),
    ).toBe('5 packages. The packages B, C and D lie in A.');
  });
});
