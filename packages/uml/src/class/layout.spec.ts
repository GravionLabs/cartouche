import type { Rect } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import {
  type Class,
  type ClassDiagram,
  classDiagramKind,
  layoutClassDiagram,
  parseClassDiagram,
  type Relation,
} from '@gravionlabs/cartouche-uml';
import sample from '../../../../docs/examples/order-domain.uml.yaml?raw';

const aClass = (id: string, fields: Partial<Class> = {}): Class => ({
  id,
  name: id,
  attributes: [],
  methods: [],
  ...fields,
});

const aDiagram = (fields: Partial<ClassDiagram>): ClassDiagram => ({
  ...classDiagramKind.create('A'),
  ...fields,
});

const relation = (
  id: string,
  from: string,
  to: string,
  kind: Relation['kind'] = 'association',
) => ({
  id,
  kind,
  from,
  to,
});

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const expectApart = (rects: readonly Rect[]) => {
  for (const [i, a] of rects.entries()) {
    for (const b of rects.slice(i + 1)) expect(overlap(a, b)).toBe(false);
  }
};

describe('layoutClassDiagram', () => {
  it('places every element of the sample, without overlaps', () => {
    const diagram = parseClassDiagram(sample);
    const { elements, routes, bounds } = layoutClassDiagram(diagram);
    for (const { id } of [...diagram.packages, ...diagram.classes, ...diagram.relations]) {
      expect(contains(bounds, elements.get(id)!)).toBe(true);
    }
    expectApart(diagram.classes.map(({ id }) => elements.get(id)!));
    expectApart(diagram.packages.map(({ id }) => elements.get(id)!));
    for (const c of diagram.classes) {
      expect(contains(elements.get(c.package!)!, elements.get(c.id)!)).toBe(true);
    }
    expect(routes.size).toBe(diagram.relations.length);
  });

  it('gives the same layout in whole pixels for the same input', () => {
    const first = layoutClassDiagram(parseClassDiagram(sample));
    expect(layoutClassDiagram(parseClassDiagram(sample))).toEqual(first);
    for (const rect of first.elements.values()) {
      expect(Object.values(rect).every(Number.isInteger)).toBe(true);
    }
  });

  it('gives the pinned layout on every system', () => {
    const diagram = aDiagram({
      classes: [aClass('a'), aClass('b')],
      relations: [relation('r', 'a', 'b')],
    });
    const { elements, routes } = layoutClassDiagram(diagram);
    expect(elements.get('a')).toEqual({ x: 0, y: 0, width: 160, height: 34 });
    expect(elements.get('b')).toEqual({ x: 0, y: 94, width: 160, height: 34 });
    expect(routes.get('r')).toEqual([
      { x: 80, y: 34 },
      { x: 80, y: 94 },
    ]);
  });

  it('sizes a class by its texts', () => {
    const long = aClass('a', {
      stereotype: 'interface',
      attributes: [{ visibility: '-', name: 'x'.repeat(30), type: 'string' }],
      methods: [{ visibility: '+', name: 'run', params: '', returns: '' }],
      notes: ['one\ntwo'],
    });
    const rect = layoutClassDiagram(aDiagram({ classes: [long] })).elements.get('a')!;
    expect(rect.width).toBe(40 * 8 + 24);
    expect(rect.height).toBe(4 * 16 + 6 * 18);
  });

  it('keeps given positions and places the rest beside them', () => {
    const diagram = aDiagram({
      classes: [aClass('a', { position: { x: -50, y: 700 } }), aClass('b'), aClass('c')],
      relations: [relation('r', 'a', 'b')],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('a')).toMatchObject({ x: -50, y: 700 });
    expectApart(['a', 'b', 'c'].map((id) => elements.get(id)!));
  });

  it('puts a parent above its subclass', () => {
    const diagram = aDiagram({
      classes: [aClass('child'), aClass('parent')],
      relations: [relation('r', 'child', 'parent', 'inheritance')],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('parent')!.y).toBeLessThan(elements.get('child')!.y);
  });

  it('follows the direction', () => {
    const diagram = aDiagram({
      direction: 'left-right',
      classes: [aClass('a'), aClass('b')],
      relations: [relation('r', 'a', 'b')],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('a')!.x).toBeLessThan(elements.get('b')!.x);
    expect(elements.get('a')!.y).toBe(elements.get('b')!.y);
  });

  it('sizes packages around their classes, placed or not', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'auto', name: 'Auto' },
        { id: 'mixed', name: 'Mixed' },
        { id: 'at', name: 'At', position: { x: 2000, y: 100 } },
      ],
      classes: [
        aClass('a', { package: 'auto' }),
        aClass('b', { package: 'auto' }),
        aClass('c', { package: 'mixed', position: { x: 500, y: 500 } }),
        aClass('d', { package: 'mixed' }),
        aClass('e', { package: 'at' }),
      ],
      relations: [relation('r', 'a', 'b'), relation('s', 'a', 'd')],
    });
    const { elements } = layoutClassDiagram(diagram);
    for (const c of diagram.classes) {
      expect(contains(elements.get(c.package!)!, elements.get(c.id)!)).toBe(true);
    }
    expect(elements.get('at')).toMatchObject({ x: 2000, y: 100 });
    expect(elements.get('c')).toMatchObject({ x: 500, y: 500 });
    expectApart(diagram.packages.map(({ id }) => elements.get(id)!));
  });

  it('keeps the given size of a package and places an empty one', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'p', name: 'P', position: { x: 1, y: 2 }, size: { width: 30, height: 40 } },
        { id: 'empty', name: 'Empty' },
        { id: 'sized', name: 'Sized', size: { width: 500, height: 300 } },
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('p')).toEqual({ x: 1, y: 2, width: 30, height: 40 });
    expect(elements.get('empty')).toMatchObject({ width: 200, height: 120 });
    expect(elements.get('sized')).toMatchObject({ width: 500, height: 300 });
  });

  it('places classes into the given size of a package without a position', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'p', name: 'P', size: { width: 420, height: 300 } },
        { id: 'q', name: 'Q' },
      ],
      classes: [
        aClass('a', { package: 'p' }),
        aClass('b', { package: 'p' }),
        aClass('c', { package: 'p' }),
        aClass('d', { package: 'q' }),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('p')).toMatchObject({ width: 420, height: 300 });
    for (const c of diagram.classes) {
      expect(contains(elements.get(c.package!)!, elements.get(c.id)!)).toBe(true);
    }
    expectApart(['a', 'b', 'c', 'd'].map((id) => elements.get(id)!));
    expectApart([elements.get('p')!, elements.get('q')!]);
  });

  it('keeps others clear of classes that do not fit into the given size of a package', () => {
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'P', size: { width: 200, height: 80 } }],
      classes: [
        aClass('a', { package: 'p' }),
        aClass('b', { package: 'p' }),
        aClass('c', { package: 'p' }),
        aClass('other'),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('p')).toMatchObject({ width: 200, height: 80 });
    expectApart(['a', 'b', 'c', 'other'].map((id) => elements.get(id)!));
  });

  it('places beside the given ones what does not fit into a given size', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'p', name: 'P', position: { x: 0, y: 0 }, size: { width: 220, height: 100 } },
      ],
      classes: [
        aClass('a', { package: 'p', position: { x: 24, y: 32 } }),
        aClass('b', { package: 'p' }),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    expect(elements.get('p')).toEqual({ x: 0, y: 0, width: 220, height: 100 });
    expect(elements.get('b')).toMatchObject({ x: 24 + 160 + 80, y: 32 });
  });

  it('places below what would cover another package beside the placed classes', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'p', name: 'p' },
        { id: 'q', name: 'q' },
      ],
      classes: [
        aClass('a', { package: 'p', position: { x: 24, y: 32 } }),
        aClass('b', { package: 'q', position: { x: 264, y: 32 } }),
        aClass('n', { package: 'p' }),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [p, q, a, b, n] = ['p', 'q', 'a', 'b', 'n'].map((id) => elements.get(id)!);
    expect(n!.x).toBe(a!.x);
    expect(n!.y).toBeGreaterThan(a!.y + a!.height);
    expect(contains(p!, n!)).toBe(true);
    expectApart([p!, q!]);
    expectApart([a!, b!, n!]);
  });

  it('places past the others what fits neither beside nor below the placed classes', () => {
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'p' }],
      classes: [
        aClass('a', { package: 'p', position: { x: 24, y: 32 } }),
        aClass('right', { position: { x: 264, y: 32 } }),
        aClass('under', { position: { x: 24, y: 130 } }),
        aClass('n', { package: 'p' }),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [a, beside, under, n] = ['a', 'right', 'under', 'n'].map((id) => elements.get(id)!);
    expect(n!.y).toBeGreaterThan(under!.y + under!.height);
    expectApart([a!, beside!, under!, n!]);
  });

  it('places past its own placed classes too what fits neither beside nor below them', () => {
    const attributes = Array.from({ length: 25 }, () => ({
      visibility: '-' as const,
      name: 'x',
      type: 'int',
    }));
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'p' }],
      classes: [
        aClass('a', { package: 'p', position: { x: 0, y: 0 }, attributes }),
        aClass('o', { position: { x: 190, y: 0 } }),
        aClass('n', { package: 'p', name: 'n'.repeat(50) }),
      ],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [a, o, n] = ['a', 'o', 'n'].map((id) => elements.get(id)!);
    expect(n!.y).toBeGreaterThan(a!.y + a!.height);
    expectApart([a!, o!, n!]);
  });

  describe('in a package with a given position and size', () => {
    const p = { id: 'p', name: 'P', position: { x: 0, y: 0 }, size: { width: 500, height: 400 } };
    const n = aClass('n', { package: 'p' });

    it('keeps clear of a placed class without a package', () => {
      const diagram = aDiagram({
        packages: [p],
        classes: [aClass('loose', { position: { x: 24, y: 32 } }), n],
      });
      const { elements } = layoutClassDiagram(diagram);
      expect(elements.get('loose')).toMatchObject({ x: 24, y: 32 });
      expect(contains(elements.get('p')!, elements.get('n')!)).toBe(true);
      expectApart(['loose', 'n'].map((id) => elements.get(id)!));
    });

    it('keeps clear of a foreign class beside an own placed one', () => {
      const diagram = aDiagram({
        packages: [p],
        classes: [
          aClass('own', { package: 'p', position: { x: 24, y: 32 } }),
          aClass('loose', { position: { x: 208, y: 32 } }),
          n,
        ],
      });
      const { elements } = layoutClassDiagram(diagram);
      expect(contains(elements.get('p')!, elements.get('n')!)).toBe(true);
      expectApart(['own', 'loose', 'n'].map((id) => elements.get(id)!));
    });

    it('keeps clear of another package that reaches into it', () => {
      const diagram = aDiagram({
        packages: [p, { id: 'q', name: 'Q' }],
        classes: [aClass('other', { package: 'q', position: { x: 24, y: 32 } }), n],
      });
      const { elements } = layoutClassDiagram(diagram);
      expect(contains(elements.get('p')!, elements.get('n')!)).toBe(true);
      expectApart(['q', 'n'].map((id) => elements.get(id)!));
    });

    it('keeps clear of the classes of another package that covers it', () => {
      const q = { ...p, id: 'q', size: { width: 1000, height: 1000 } };
      const diagram = aDiagram({
        packages: [p, q],
        classes: [aClass('other', { package: 'q', position: { x: 24, y: 32 } }), n],
      });
      const { elements } = layoutClassDiagram(diagram);
      expect(contains(elements.get('p')!, elements.get('n')!)).toBe(true);
      expectApart(['other', 'n'].map((id) => elements.get(id)!));
    });
  });

  it('keeps the hierarchy inside a package with a given size', () => {
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'P', size: { width: 1000, height: 1000 } }],
      classes: [aClass('child', { package: 'p' }), aClass('parent', { package: 'p' })],
      relations: [relation('r', 'child', 'parent', 'inheritance')],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [p, child, parent] = ['p', 'child', 'parent'].map((id) => elements.get(id)!);
    expect(p).toMatchObject({ width: 1000, height: 1000 });
    expect(parent!.y + parent!.height).toBeLessThan(child!.y);
    expect(contains(p!, child!)).toBe(true);
    expect(contains(p!, parent!)).toBe(true);
  });

  it('keeps the hierarchy beside the placed classes of a package with a given size', () => {
    const diagram = aDiagram({
      packages: [
        { id: 'p', name: 'P', position: { x: 100, y: 50 }, size: { width: 1000, height: 1000 } },
      ],
      classes: [
        aClass('a', { package: 'p', position: { x: 124, y: 82 } }),
        aClass('child', { package: 'p' }),
        aClass('parent', { package: 'p' }),
      ],
      relations: [relation('r', 'child', 'parent', 'inheritance')],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [p, a, child, parent] = ['p', 'a', 'child', 'parent'].map((id) => elements.get(id)!);
    expect(parent!.y + parent!.height).toBeLessThan(child!.y);
    expect(contains(p!, child!)).toBe(true);
    expect(contains(p!, parent!)).toBe(true);
    expectApart([a!, child!, parent!]);
  });

  it('packs into a given size the classes whose hierarchy does not fit', () => {
    const diagram = aDiagram({
      packages: [{ id: 'p', name: 'P', size: { width: 400, height: 100 } }],
      classes: [aClass('child', { package: 'p' }), aClass('parent', { package: 'p' })],
      relations: [relation('r', 'child', 'parent', 'inheritance')],
    });
    const { elements } = layoutClassDiagram(diagram);
    const [p, child, parent] = ['p', 'child', 'parent'].map((id) => elements.get(id)!);
    expect(contains(p!, child!)).toBe(true);
    expect(contains(p!, parent!)).toBe(true);
    expectApart([child!, parent!]);
  });

  it('gives a relation to an unknown class no rectangle', () => {
    const diagram = aDiagram({
      classes: [aClass('a', { package: 'nowhere' })],
      relations: [relation('r', 'a', 'gone')],
    });
    const { elements, routes } = layoutClassDiagram(diagram);
    expect([...elements.keys()]).toEqual(['a']);
    expect(routes.size).toBe(0);
  });

  it('keeps relations between the same classes apart, and loops one to itself', () => {
    const diagram = aDiagram({
      classes: [aClass('a'), aClass('b')],
      relations: [relation('r', 'a', 'b'), relation('s', 'b', 'a'), relation('self', 'a', 'a')],
    });
    const { routes, elements, bounds } = layoutClassDiagram(diagram);
    expect(routes.get('r')![0]!.x).not.toBe(routes.get('s')![1]!.x);
    expect(routes.get('self')).toHaveLength(5);
    expect(contains(bounds, elements.get('self')!)).toBe(true);
  });

  it('gives an empty diagram empty bounds', () => {
    expect(layoutClassDiagram(aDiagram({})).bounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });

  it('is the layout of the kind', () => {
    const diagram = parseClassDiagram(sample);
    expect(classDiagramKind.layout(diagram)).toEqual(layoutClassDiagram(diagram));
  });

  it('lays out 200 classes in 20 packages within 2 seconds', { timeout: 20_000 }, () => {
    const ids = Array.from({ length: 200 }, (_, i) => `c${i}`);
    const diagram = aDiagram({
      packages: Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
      classes: ids.map((id, i) =>
        aClass(id, {
          package: `p${i % 20}`,
          attributes: [{ visibility: '-', name: 'id', type: 'string' }],
        }),
      ),
      // Within each package and across packages.
      relations: ids.flatMap((id, i) => [
        ...(i >= 20 ? [relation(`in${i}`, `c${i - 20}`, id)] : []),
        ...(i % 4 === 0 ? [relation(`out${i}`, id, `c${(i + 7) % 200}`)] : []),
      ]),
    });
    const start = Date.now();
    const { elements } = layoutClassDiagram(diagram);
    const took = Date.now() - start;
    expect(elements.size).toBe(220 + diagram.relations.length);
    expect(took).toBeLessThan(2000);
  });
});
