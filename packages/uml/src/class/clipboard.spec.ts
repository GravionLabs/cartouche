import { describe, expect, it } from 'vitest';
import {
  addClass,
  addPackage,
  type ClassDiagram,
  copyClassElements,
  layoutClassDiagram,
  parseClassDiagram,
  pasteClassElements,
  serializeClassDiagram,
  validateClassDiagram,
} from '@gravionlabs/cartouche-uml';

const ARRANGED = parseClassDiagram(`kind: class-diagram
version: 1
name: Orders
packages:
  - { id: domain, name: Domain, position: { x: 0, y: 0 } }
classes:
  - id: order
    name: Order
    package: domain
    color: blue
    attributes:
      - { visibility: "-", name: total, type: Money }
    methods:
      - { visibility: "+", name: add, params: "line: Line", returns: void }
    notes: [Aggregate root]
    position: { x: 24, y: 40 }
  - { id: line, name: Line, package: domain, position: { x: 24, y: 300 } }
  - { id: clock, name: Clock, position: { x: 900, y: 0 } }
relations:
  - { id: has, kind: composition, from: order, to: line, multiplicity: { from: "1" } }
  - { id: reads, kind: dependency, from: order, to: clock }
`);

const OTHER = parseClassDiagram(`kind: class-diagram
version: 1
name: Other
classes:
  - { id: class-1, name: Here, position: { x: 0, y: 0 } }
`);

/** The same without any position. */
const automatic = (diagram: ClassDiagram): ClassDiagram =>
  parseClassDiagram(serializeClassDiagram(diagram).replace(/\n +position:(\n +[xy]: .*)+/g, ''));

const ids = (diagram: ClassDiagram) =>
  [...diagram.packages, ...diagram.classes, ...diagram.relations].map((e) => e.id);
const added = (before: ClassDiagram, after: ClassDiagram) => ({
  packages: after.packages.slice(before.packages.length),
  classes: after.classes.slice(before.classes.length),
  relations: after.relations.slice(before.relations.length),
});
const overlap = (diagram: ClassDiagram, a: string, b: string) => {
  const { elements } = layoutClassDiagram(diagram);
  const [p, q] = [elements.get(a)!, elements.get(b)!];
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
};

describe('copying classes and packages', () => {
  it('takes the selection and the relations within it, as a diagram that reads again', () => {
    const copy = copyClassElements(ARRANGED, ['order', 'line', 'reads'])!;

    expect(copy.classes.map((c) => c.id)).toEqual(['order', 'line']);
    // The relation to the class that is not selected is left out.
    expect(copy.relations.map((r) => r.id)).toEqual(['has']);
    expect(copy.packages).toEqual([]);
    expect(copy.classes.map((c) => c.package)).toEqual([undefined, undefined]);
    expect(parseClassDiagram(serializeClassDiagram(copy))).toEqual(copy);
    expect(validateClassDiagram(copy)).toEqual([]);
  });

  it('takes the classes of a selected package with it', () => {
    const copy = copyClassElements(ARRANGED, ['domain'])!;

    expect(copy.packages.map((p) => p.id)).toEqual(['domain']);
    expect(copy.classes.map((c) => [c.id, c.package])).toEqual([
      ['order', 'domain'],
      ['line', 'domain'],
    ]);
  });

  it('gives the places of an automatic layout', () => {
    const copy = copyClassElements(automatic(ARRANGED), ['clock'])!;
    const { x, y } = layoutClassDiagram(automatic(ARRANGED)).elements.get('clock')!;

    expect(copy.classes[0]!.position).toEqual({ x, y });
  });

  it('takes nothing without a class or package', () => {
    expect(copyClassElements(ARRANGED, ['has'])).toBeUndefined();
    expect(copyClassElements(ARRANGED, [])).toBeUndefined();
  });
});

describe('pasting classes and packages', () => {
  const copy = copyClassElements(ARRANGED, ['order', 'line'])!;

  it('adds them with new ids and all they had, and changes nothing that was there', () => {
    const { diagram, ids: pasted, idOf } = pasteClassElements(ARRANGED, copy);
    const { classes, relations } = added(ARRANGED, diagram);

    expect(diagram.classes.slice(0, 3)).toEqual(ARRANGED.classes);
    expect(diagram.packages).toEqual(ARRANGED.packages);
    expect(new Set(ids(diagram)).size).toBe(ids(diagram).length);
    expect(pasted).toEqual([...classes, ...relations].map((e) => e.id));
    expect([...idOf]).toEqual([
      ['order', classes[0]!.id],
      ['line', classes[1]!.id],
      ['has', relations[0]!.id],
    ]);
    const { id: _, position, ...first } = classes[0]!;
    const { id: __, position: ___, ...original } = ARRANGED.classes[0]!;
    expect(first).toEqual(original);
    expect(relations).toEqual([
      { ...ARRANGED.relations[0]!, id: relations[0]!.id, from: classes[0]!.id, to: classes[1]!.id },
    ]);
    expect(position).toBeDefined();
    expect(validateClassDiagram(diagram).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('puts the copies beside the originals, covering nothing, also a second time', () => {
    let { diagram } = pasteClassElements(ARRANGED, copy);
    diagram = pasteClassElements(diagram, copy).diagram;
    const [order, , , first, , second] = diagram.classes;

    expect(first!.position!.x).toBeGreaterThan(order!.position!.x);
    expect(second!.position!.x).toBeGreaterThan(first!.position!.x);
    for (const [i, a] of diagram.classes.entries()) {
      for (const b of diagram.classes.slice(i + 1)) {
        expect(overlap(diagram, a.id, b.id), `${a.id} on ${b.id}`).toBe(false);
      }
    }
  });

  it('puts them around the middle of the view in another diagram', () => {
    const { diagram } = pasteClassElements(OTHER, copy, { x: 2000, y: 1000 });
    const { classes } = added(OTHER, diagram);
    const { elements } = layoutClassDiagram(diagram);
    const rects = classes.map((c) => elements.get(c.id)!);
    const left = Math.min(...rects.map((r) => r.x));
    const right = Math.max(...rects.map((r) => r.x + r.width));

    expect(Math.abs((left + right) / 2 - 2000)).toBeLessThanOrEqual(1);
    expect(classes.map((c) => c.id)).not.toContain('class-1');
    // The arrangement among them stays.
    expect(classes[1]!.position!.y - classes[0]!.position!.y).toBe(260);
  });

  it('moves them off what is in the middle of the view', () => {
    const { diagram } = pasteClassElements(OTHER, copy, { x: 0, y: 0 });

    for (const c of added(OTHER, diagram).classes) {
      expect(overlap(diagram, 'class-1', c.id)).toBe(false);
    }
  });

  it('leaves the places to the automatic layout where it places what is there', () => {
    const before = automatic(ARRANGED);
    const { diagram } = pasteClassElements(before, copy);

    expect(diagram.classes.every((c) => c.position === undefined)).toBe(true);
    expect(diagram.classes.slice(0, 3)).toEqual(before.classes);
  });

  describe('into a diagram that is only partly arranged', () => {
    const apart = parseClassDiagram(`kind: class-diagram
version: 1
name: Apart
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 3000, y: 0 } }
`);
    const places = (diagram: ClassDiagram, of: ClassDiagram) => {
      const { elements } = layoutClassDiagram(diagram);
      return [...of.packages, ...of.classes].map((e) => elements.get(e.id));
    };

    it.each([
      ['package', addPackage(apart, { name: 'New' })],
      ['class', addClass(apart, { name: 'New' })],
    ])('puts a copy beside its original with one unplaced %s', (_, before) => {
      const { diagram } = pasteClassElements(before, copyClassElements(before, ['a'])!);
      const pasted = added(before, diagram).classes[0]!;

      expect(pasted.position!.x).toBeGreaterThan(0);
      expect(pasted.position!.x).toBeLessThan(400);
      expect(pasted.position!.y).toBe(0);
      expect(places(diagram, before)).toEqual(places(before, before));
    });

    it.each([
      ['package', addPackage(OTHER, { name: 'New' })],
      ['class', addClass(OTHER, { name: 'New' })],
    ])('puts a copy below where beside would move an unplaced %s', (_, before) => {
      const { diagram } = pasteClassElements(before, copyClassElements(before, ['class-1'])!);
      const pasted = added(before, diagram).classes[0]!;

      expect(pasted.position!.x).toBe(0);
      expect(pasted.position!.y).toBeGreaterThan(0);
      expect(places(diagram, before)).toEqual(places(before, before));
    });
  });

  it('lets a copy join the package of its original', () => {
    const { diagram } = pasteClassElements(ARRANGED, copy);

    expect(added(ARRANGED, diagram).classes.map((c) => c.package)).toEqual(['domain', 'domain']);
  });

  it('keeps a copy out of a package with a given size that has no room for it', () => {
    const before: ClassDiagram = {
      ...ARRANGED,
      packages: [{ ...ARRANGED.packages[0]!, size: { width: 250, height: 450 } }],
    };
    const { diagram } = pasteClassElements(before, copy);

    expect(diagram.packages).toEqual(before.packages);
    expect(added(before, diagram).classes.map((c) => c.package)).toEqual([undefined, undefined]);
  });

  it('copies a package under a new id with its classes', () => {
    const { diagram } = pasteClassElements(ARRANGED, copyClassElements(ARRANGED, ['domain'])!);
    const { packages, classes } = added(ARRANGED, diagram);

    expect(packages.map((p) => p.name)).toEqual(['Domain']);
    expect(packages[0]!.id).not.toBe('domain');
    expect(classes.map((c) => c.package)).toEqual([packages[0]!.id, packages[0]!.id]);
    expect(overlap(diagram, 'domain', packages[0]!.id)).toBe(false);
  });

  it('takes no id that is only referred to', () => {
    const before: ClassDiagram = {
      ...OTHER,
      relations: [{ id: 'r', kind: 'association', from: 'class-1', to: 'class-2' }],
    };
    const { diagram } = pasteClassElements(before, copy);

    expect(added(before, diagram).classes.map((c) => c.id)).not.toContain('class-2');
  });

  it('gives the diagram it got for nothing to paste', () => {
    const empty = { ...OTHER, classes: [] };

    expect(pasteClassElements(ARRANGED, empty).diagram).toBe(ARRANGED);
  });
});

describe('pasting relations with bends', () => {
  const BENT = parseClassDiagram(`kind: class-diagram
version: 1
name: Bent
classes:
  - { id: a, name: A, position: { x: 0, y: 0 } }
  - { id: b, name: B, position: { x: 0, y: 300 } }
relations:
  - { id: r, kind: association, from: a, to: b, bends: [{ x: 300, y: 100 }, { x: 300, y: 250 }] }
`);

  it('moves the bends with the pasted block', () => {
    const copy = copyClassElements(BENT, ['a', 'b'])!;

    const { diagram } = pasteClassElements(BENT, copy);

    const [original, pasted] = diagram.classes.filter((c) => c.name === 'A');
    const by = {
      x: pasted!.position!.x - original!.position!.x,
      y: pasted!.position!.y - original!.position!.y,
    };
    expect(by).not.toEqual({ x: 0, y: 0 });
    expect(diagram.relations.at(-1)!.bends).toEqual([
      { x: 300 + by.x, y: 100 + by.y },
      { x: 300 + by.x, y: 250 + by.y },
    ]);
  });

  it('gives pasted relations none when the block gets no place', () => {
    // A position here would move what the layout places.
    const target = parseClassDiagram(`kind: class-diagram
version: 1
name: Automatic
classes:
  - { id: here, name: Here }
`);

    const { diagram } = pasteClassElements(target, copyClassElements(BENT, ['a', 'b'])!);

    expect(diagram.classes.at(-1)!.position).toBeUndefined();
    expect(diagram.relations).toHaveLength(1);
    expect(diagram.relations[0]).not.toHaveProperty('bends');
  });
});
