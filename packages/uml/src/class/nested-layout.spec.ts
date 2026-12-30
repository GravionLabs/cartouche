// @vitest-environment jsdom
// Packages drawn inside others: the layout, the picture, the comparison and what is pasted.
import type { Rect } from '@gravionlabs/cartouche-format';
import {
  type Class,
  type ClassDiagram,
  classDiagramKind,
  copyClassElements,
  layoutClassDiagram,
  type Package,
  parseClassDiagram,
  pasteClassElements,
  renderClassDiagramDiffSvg,
  renderClassDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { classDiagramPart } from './part';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelector(selector: string): Element | null;
  querySelectorAll(selector: string): Iterable<Element>;
}
declare const DOMParser: new () => {
  parseFromString(text: string, type: 'image/svg+xml'): Element;
};

const aClass = (id: string, fields: Partial<Class> = {}): Class => ({
  id,
  name: id,
  attributes: [],
  methods: [],
  ...fields,
});
const aPackage = (id: string, fields: Partial<Package> = {}): Package => ({
  id,
  name: id,
  ...fields,
});
const aDiagram = (
  packages: readonly Package[],
  classes: readonly Class[],
  fields: Partial<ClassDiagram> = {},
): ClassDiagram => ({ ...classDiagramKind.create('A'), packages, classes, ...fields });

const right = (r: Rect) => r.x + r.width;
const bottom = (r: Rect) => r.y + r.height;
const overlap = (a: Rect, b: Rect) =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
/** Whether there is the room a package keeps around what lies in it, below its name on top. */
const holds = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x + 24 &&
  inner.y >= outer.y + 32 &&
  right(inner) <= right(outer) - 24 &&
  bottom(inner) <= bottom(outer) - 24;
const layoutOf = (diagram: ClassDiagram) => {
  const { elements } = layoutClassDiagram(diagram);
  return (id: string) => elements.get(id)!;
};

describe('the layout of packages in packages', () => {
  it('puts a package into its parent, which is as large as it needs to be', () => {
    const at = layoutOf(
      aDiagram(
        [aPackage('inner', { parent: 'outer' }), aPackage('outer')],
        [aClass('a', { package: 'inner' })],
      ),
    );

    expect(at('outer')).toEqual({ x: 0, y: 0, width: 256, height: 176 });
    expect(at('inner')).toEqual({ x: 24, y: 32, width: 208, height: 120 });
    expect(at('a')).toEqual({ x: 48, y: 64, width: 160, height: 34 });
  });

  it('arranges packages and classes of one level by the relations across them', () => {
    const at = layoutOf(
      aDiagram(
        [
          aPackage('outer'),
          aPackage('one', { parent: 'outer' }),
          aPackage('two', { parent: 'outer' }),
        ],
        [
          aClass('a', { package: 'one' }),
          aClass('b', { package: 'two' }),
          aClass('c', { package: 'outer' }),
          aClass('d'),
        ],
        {
          relations: [
            { id: 'r', kind: 'association', from: 'a', to: 'b' },
            { id: 's', kind: 'association', from: 'b', to: 'c' },
            { id: 't', kind: 'association', from: 'a', to: 'd' },
          ],
        },
      ),
    );

    expect(bottom(at('one'))).toBeLessThan(at('two').y);
    expect(bottom(at('two'))).toBeLessThan(at('c').y);
    expect(bottom(at('outer'))).toBeLessThan(at('d').y);
  });

  it('takes a given size as the smallest one', () => {
    const sized = (width: number, height: number) =>
      layoutOf(
        aDiagram(
          [
            aPackage('outer', { size: { width, height } }),
            aPackage('inner', { parent: 'outer', size: { width: 30, height: 40 } }),
          ],
          [aClass('a', { package: 'inner' })],
        ),
      );

    expect(sized(600, 500)('outer')).toMatchObject({ width: 600, height: 500 });
    expect(sized(600, 500)('inner')).toMatchObject({ width: 208, height: 90 });
    expect(sized(10, 10)('outer')).toMatchObject({ width: 256, height: 146 });
  });

  it('keeps the given size of a package that neither holds one nor lies in one', () => {
    const at = layoutOf(
      aDiagram(
        [
          aPackage('alone', { size: { width: 30, height: 40 } }),
          aPackage('outer'),
          aPackage('inner', { parent: 'outer' }),
        ],
        [aClass('a', { package: 'alone' })],
      ),
    );

    expect(at('alone')).toMatchObject({ width: 30, height: 40 });
  });

  it('takes a position as one of the whole diagram', () => {
    const at = layoutOf(
      aDiagram(
        [
          aPackage('outer', { position: { x: 100, y: 100 } }),
          aPackage('inner', { parent: 'outer', position: { x: 500, y: 300 } }),
        ],
        [aClass('a', { package: 'inner' }), aClass('b', { package: 'outer' })],
      ),
    );

    expect(at('outer')).toMatchObject({ x: 100, y: 100 });
    expect(at('inner')).toMatchObject({ x: 500, y: 300 });
    expect(at('a')).toMatchObject({ x: 524, y: 332 });
    expect(holds(at('outer'), at('inner'))).toBe(true);
    expect(holds(at('outer'), at('b'))).toBe(true);
    expect(overlap(at('inner'), at('b'))).toBe(false);
  });

  it('grows to the left and up around a package that was put there', () => {
    const at = layoutOf(
      aDiagram(
        [
          aPackage('outer', { position: { x: 0, y: 0 }, size: { width: 300, height: 200 } }),
          aPackage('inner', { parent: 'outer', position: { x: -100, y: -50 } }),
        ],
        [],
      ),
    );

    expect(at('outer')).toEqual({ x: -124, y: -82, width: 424, height: 282 });
  });

  it('takes its place from a class deep inside that has one', () => {
    const at = layoutOf(
      aDiagram(
        [aPackage('outer'), aPackage('inner', { parent: 'outer' }), aPackage('other')],
        [
          aClass('a', { package: 'inner', position: { x: 1000, y: 1000 } }),
          aClass('b', { package: 'other' }),
        ],
      ),
    );

    expect(at('a')).toMatchObject({ x: 1000, y: 1000 });
    expect(at('outer')).toMatchObject({ x: 952, y: 936 });
    expect(overlap(at('outer'), at('other'))).toBe(false);
  });

  it('draws packages with an unknown parent or in a circle beside the others', () => {
    const diagram = (parents: readonly (string | undefined)[]) =>
      aDiagram(
        parents.map((parent, i) => aPackage(`p${i}`, parent === undefined ? {} : { parent })),
        [],
      );

    expect(layoutClassDiagram(diagram(['gone', 'p2', 'p1', 'p3']))).toEqual(
      layoutClassDiagram(diagram([undefined, undefined, undefined, undefined])),
    );
  });
});

const coordinate = fc.integer({ min: -400, max: 1200 });
const position = fc.option(fc.record({ x: coordinate, y: coordinate }), { nil: undefined });
const extent = fc.integer({ min: 0, max: 900 });
const size = fc.option(fc.record({ width: extent, height: extent }), { nil: undefined });

/** Packages of which each lies in one before it or in none, with or without places. */
const nested = (places: boolean): fc.Arbitrary<ClassDiagram> => {
  const place = places ? position : fc.constant(undefined);
  return fc
    .record({
      direction: fc.constantFrom('top-bottom' as const, 'left-right' as const),
      packages: fc.array(fc.record({ parent: fc.nat(6), position: place, size }), {
        minLength: 2,
        maxLength: 6,
      }),
      classes: fc.array(
        fc.record({ within: fc.nat(6), position: place, letters: fc.integer({ min: 1, max: 30 }) }),
        { maxLength: 8 },
      ),
      relations: fc.array(fc.record({ from: fc.nat(7), to: fc.nat(7) }), { maxLength: 6 }),
    })
    .map(({ direction, packages, classes, relations }) => {
      const defined = <T extends object>(value: T) =>
        Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
      return aDiagram(
        packages.map((p, i) =>
          aPackage(
            `p${i}`,
            defined({ ...p, parent: i > 0 && p.parent > 0 ? `p${(p.parent - 1) % i}` : undefined }),
          ),
        ),
        classes.map((c, i) =>
          aClass(`c${i}`, {
            name: 'N'.repeat(c.letters),
            ...defined({
              position: c.position,
              package: c.within < packages.length ? `p${c.within}` : undefined,
            }),
          }),
        ),
        {
          direction,
          relations: relations
            .filter(({ from, to }) => from < classes.length && to < classes.length)
            .map(({ from, to }, i) => ({
              id: `r${i}`,
              kind: 'association',
              from: `c${from}`,
              to: `c${to}`,
              label: 'uses',
            })),
        },
      );
    });
};

/** The parent of each package or class that lies in one. */
const parentsOf = ({ packages, classes }: ClassDiagram): [string, string][] => [
  ...packages.flatMap((p): [string, string][] => (p.parent ? [[p.id, p.parent]] : [])),
  ...classes.flatMap((c): [string, string][] => (c.package ? [[c.id, c.package]] : [])),
];
const isNested = ({ packages }: ClassDiagram, id: string) =>
  packages.some((p) => (p.id === id && p.parent) || p.parent === id);

describe('the layout of packages in packages, property-based', () => {
  it('encloses what lies in a package, and keeps given places and smallest sizes', () => {
    fc.assert(
      fc.property(nested(true), (diagram) => {
        const at = layoutOf(diagram);
        const placed = <T extends { readonly position?: { x: number; y: number } }>(list: T[]) =>
          list.flatMap((e) => (e.position ? [{ ...e, position: e.position }] : []));
        const packages = diagram.packages.filter(({ id }) => isNested(diagram, id));
        const inside = parentsOf(diagram).filter(([, parent]) => isNested(diagram, parent));

        for (const [id, parent] of inside) expect(holds(at(parent), at(id))).toBe(true);
        for (const { id, size: least } of packages) {
          expect(at(id).width).toBeGreaterThanOrEqual(least?.width ?? 200);
          expect(at(id).height).toBeGreaterThanOrEqual(least?.height ?? 120);
        }
        for (const { id, position: corner } of placed(packages)) {
          expect(at(id).x).toBeLessThanOrEqual(corner.x);
          expect(at(id).y).toBeLessThanOrEqual(corner.y);
        }
        for (const c of placed([...diagram.classes])) expect(at(c.id)).toMatchObject(c.position);
      }),
      RUNS,
    );
  });

  it('covers nothing when it places everything itself', () => {
    fc.assert(
      fc.property(nested(false), (diagram) => {
        const at = layoutOf(diagram);
        const parents = new Map(parentsOf(diagram));
        const all = [...diagram.packages, ...diagram.classes].map(({ id }) => id);
        for (const [i, a] of all.entries()) {
          for (const b of all.slice(i + 1)) {
            if (parents.get(a) !== parents.get(b)) continue;
            expect(overlap(at(a), at(b)), `${a} and ${b}`).toBe(false);
          }
        }
      }),
      RUNS,
    );
  });

  it('draws the same when every place it gave is stored, but for a rounded pixel', () => {
    fc.assert(
      fc.property(nested(false), (placed) => {
        // The first layout also leaves room for labels, which stored places do not say.
        const diagram = { ...placed, relations: [] };
        const at = layoutOf(diagram);
        const corner = ({ id }: { readonly id: string }) => ({
          position: { x: at(id).x, y: at(id).y },
        });
        const stored = {
          ...diagram,
          packages: diagram.packages.map((p) => ({ ...p, ...corner(p) })),
          classes: diagram.classes.map((c) => ({ ...c, ...corner(c) })),
        };
        const again = layoutOf(stored);
        for (const { id } of [...diagram.packages, ...diagram.classes]) {
          // Half a pixel of the automatic places is rounded away when they are stored.
          for (const side of ['x', 'y', 'width', 'height'] as const) {
            expect(Math.abs(again(id)[side] - at(id)[side])).toBeLessThanOrEqual(1);
          }
        }
      }),
      RUNS,
    );
  });
});

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
/** The names of the cards and packages in the order they are drawn, with their boxes and marks. */
const drawn = (svg: string) =>
  [...read(svg).querySelectorAll('svg > g')].flatMap((group) => {
    const rect = group.querySelector('rect');
    const name = group.querySelector('text')?.textContent;
    if (!rect || !name || group.getAttribute('class') === 'legend') return [];
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((a) =>
      Number(rect.getAttribute(a)),
    );
    const mark = group.querySelector('[class^="mark-"]')?.getAttribute('class');
    return [{ name, mark, box: { x: x!, y: y!, width: width!, height: height! } }];
  });
const boxesOf = (svg: string) => {
  const found = new Map(drawn(svg).map(({ name, box }) => [name, box]));
  return (name: string) => found.get(name)!;
};

describe('the picture of packages in packages', () => {
  it('has the inner package over the outer one, whatever their order in the file', () => {
    const svg = renderClassDiagramSvg(
      aDiagram(
        [aPackage('c', { parent: 'b' }), aPackage('b', { parent: 'a' }), aPackage('a')],
        [aClass('k', { package: 'c' })],
      ),
    );

    expect(drawn(svg).map(({ name }) => name)).toEqual(['a', 'b', 'c', 'k']);
    expect(holds(boxesOf(svg)('a'), boxesOf(svg)('b'))).toBe(true);
    expect(holds(boxesOf(svg)('b'), boxesOf(svg)('c'))).toBe(true);
  });

  it('keeps the packages around a selection where they are', () => {
    const diagram = aDiagram(
      [aPackage('a'), aPackage('b', { parent: 'a' }), aPackage('c', { parent: 'a' })],
      [aClass('k', { package: 'c' })],
    );

    const part = layoutOf(classDiagramPart(diagram, ['c'])!);

    for (const id of ['a', 'c', 'k']) expect(part(id)).toEqual(layoutOf(diagram)(id));
  });
});

const diagramOf = (body: string) =>
  parseClassDiagram(`kind: class-diagram\nversion: 1\nname: Shop\n${body}`);

describe('the comparison picture of packages in packages', () => {
  const marks = (svg: string) => Object.fromEntries(drawn(svg).map((d) => [d.name, d.mark]));

  it('draws removed packages in the package they lay in', () => {
    const svg = renderClassDiagramDiffSvg(
      diagramOf(`packages:
  - { id: deep, name: Deep, parent: gone }
  - { id: gone, name: Gone, parent: stays }
  - { id: stays, name: Stays }
classes:
  - { id: a, name: A, package: deep }
`),
      diagramOf('packages:\n  - { id: stays, name: Stays }\n'),
    );

    expect(marks(svg)).toEqual({
      Stays: undefined,
      Gone: 'mark-removed',
      Deep: 'mark-removed',
      A: 'mark-removed',
    });
    const at = boxesOf(svg);
    expect(holds(at('Stays'), at('Gone'))).toBe(true);
    expect(holds(at('Gone'), at('Deep'))).toBe(true);
    expect(holds(at('Deep'), at('A'))).toBe(true);
  });

  it('lets a removed package stand where it was in its parent', () => {
    const old = `packages:
  - { id: p, name: Outer, position: { x: 0, y: 0 } }
  - { id: q, name: Kept, parent: p, position: { x: 24, y: 32 } }
`;
    const svg = renderClassDiagramDiffSvg(
      diagramOf(`${old}  - { id: r, name: Gone, parent: p, position: { x: 300, y: 32 } }\n`),
      diagramOf(old),
    );

    expect(boxesOf(svg)('Gone')).toMatchObject({ x: 300, y: 32 });
  });

  it('places it anew when its parent would stretch over something new', () => {
    const old = `packages:
  - { id: p, name: Outer, position: { x: 0, y: 0 } }
  - { id: q, name: Kept, parent: p, position: { x: 24, y: 32 } }
`;
    const svg = renderClassDiagramDiffSvg(
      diagramOf(`${old}  - { id: r, name: Gone, parent: p, position: { x: 600, y: 32 } }\n`),
      diagramOf(`${old}  - { id: n, name: New, position: { x: 300, y: 32 } }\n`),
    );

    const at = boxesOf(svg);
    expect(holds(at('Outer'), at('Gone'))).toBe(true);
    expect(overlap(at('Outer'), at('New'))).toBe(false);
  });

  it('gives a parent that is unknown in the new diagram no meaning', () => {
    const svg = renderClassDiagramDiffSvg(
      diagramOf('packages:\n  - { id: p, name: Gone, parent: q }\n  - { id: q, name: Stays }\n'),
      diagramOf('packages:\n  - { id: q, name: Stays, parent: p }\n'),
    );

    const at = boxesOf(svg);
    expect(holds(at('Stays'), at('Gone'))).toBe(true);
  });
});

describe('a paste into packages in packages', () => {
  it('puts the copy beside its original, in the package around it, and moves nothing', () => {
    const place = (x: number, y: number) => ({ position: { x, y } });
    const diagram = aDiagram(
      [
        aPackage('outer', place(0, 0)),
        aPackage('inner', { parent: 'outer', ...place(24, 32) }),
        aPackage('beside', { parent: 'outer', ...place(24, 400) }),
      ],
      [aClass('a', { package: 'inner', ...place(48, 64) })],
    );

    const { diagram: next, ids } = pasteClassElements(
      diagram,
      copyClassElements(diagram, ['inner'])!,
    );

    const [before, after] = [layoutOf(diagram), layoutOf(next)];
    const copy = ids[0]!;
    expect(next.packages.at(-1)).toMatchObject({ id: copy, parent: 'outer' });
    // Given a place of its own rather than left to the layout.
    expect(next.packages.at(-1)!.position).toBeDefined();
    for (const id of ['inner', 'beside', 'a']) expect(after(id)).toEqual(before(id));
    expect(holds(after('outer'), after(copy))).toBe(true);
    for (const id of ['inner', 'beside']) expect(overlap(after(id), after(copy))).toBe(false);
  });
});
