import { describe, expect, it } from 'vitest';
import {
  allowedPackageParents,
  addAttribute,
  addBend,
  addClass,
  addMethod,
  addPackage,
  addRelation,
  alignClasses,
  changeAttribute,
  changeClass,
  changeMethod,
  changePackage,
  changeRelation,
  type ClassDiagram,
  clearPositions,
  distributeClasses,
  layoutClassDiagram,
  moveBend,
  moveBendsAlong,
  moveClass,
  parseClassDiagram,
  removeAttribute,
  removeBend,
  removeClass,
  removeMethod,
  removePackage,
  removeRelation,
  serializeClassDiagram,
  setClassPackage,
} from '@gravionlabs/cartouche-uml';

/** Frozen all the way down, so that an edit that writes into its input fails. */
const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

const diagram: ClassDiagram = freeze({
  kind: 'class-diagram',
  version: 1,
  name: 'A',
  packages: [{ id: 'p', name: 'P', position: { x: 0, y: 0 }, size: { width: 9, height: 9 } }],
  classes: [
    {
      id: 'a',
      name: 'A',
      package: 'p',
      attributes: [{ visibility: '-', name: 'id', type: 'string' }],
      methods: [{ visibility: '+', name: 'run', params: '', returns: '' }],
      position: { x: 1, y: 2 },
    },
    { id: 'b', name: 'B', attributes: [], methods: [] },
  ],
  relations: [{ id: 'r', kind: 'association', from: 'a', to: 'b' }],
});

const first = (d: ClassDiagram) => d.classes[0]!;

describe('edits of a class diagram', () => {
  it('adds with ids unique across packages, classes and relations', () => {
    let next = addPackage(diagram, { name: 'Q' });
    next = addClass(next, { name: 'C', package: 'package-1' });
    next = addRelation(next, { kind: 'dependency', from: 'class-1', to: 'a' });
    expect(next.packages.at(-1)).toEqual({ id: 'package-1', name: 'Q' });
    expect(next.classes.at(-1)).toEqual({
      id: 'class-1',
      name: 'C',
      package: 'package-1',
      attributes: [],
      methods: [],
    });
    expect(next.relations.at(-1)!.id).toBe('relation-1');
    expect(addClass(next, { name: 'D' }).classes.at(-1)!.id).toBe('class-2');
  });

  it('takes no id that another kind of element has or that is only referred to', () => {
    const next = addClass(
      {
        ...diagram,
        packages: [{ id: 'class-1', name: 'P' }],
        relations: [{ id: 'r', kind: 'association', from: 'class-2', to: 'a' }],
      },
      { name: 'C' },
    );
    expect(next.classes.at(-1)!.id).toBe('class-3');
  });

  it('changes and removes optional fields', () => {
    const next = changeClass(diagram, 'a', { stereotype: 'entity', abstract: true, package: '' });
    expect(first(next)).toMatchObject({ stereotype: 'entity', abstract: true });
    expect(first(next)).not.toHaveProperty('package');
    expect(first(changeClass(next, 'a', { abstract: false }))).not.toHaveProperty('abstract');
    expect(changePackage(diagram, 'p', { layer: 'domain' }).packages[0]!.layer).toBe('domain');
    const labelled = changeRelation(diagram, 'r', { label: 'uses', multiplicity: { to: '1' } });
    expect(labelled.relations[0]).toMatchObject({ label: 'uses', multiplicity: { to: '1' } });
    expect(
      changeRelation(labelled, 'r', { multiplicity: { to: '' } }).relations[0],
    ).not.toHaveProperty('multiplicity');
  });

  it('removes a class with its relations', () => {
    const next = removeClass(diagram, 'b');
    expect(next.classes.map(({ id }) => id)).toEqual(['a']);
    expect(next.relations).toEqual([]);
  });

  it('removes a package and keeps its classes', () => {
    const next = removePackage(diagram, 'p');
    expect(next.packages).toEqual([]);
    expect(next.classes).toHaveLength(2);
    expect(first(next)).not.toHaveProperty('package');
  });

  it('removes a relation', () => {
    expect(removeRelation(diagram, 'r').relations).toEqual([]);
  });

  it('adds, changes and removes members', () => {
    const attribute = { visibility: '+', name: 'n', type: '' } as const;
    expect(first(addAttribute(diagram, 'a', attribute)).attributes).toHaveLength(2);
    expect(first(changeAttribute(diagram, 'a', 0, { type: undefined })).attributes[0]!.type).toBe(
      '',
    );
    expect(first(removeAttribute(diagram, 'a', 0)).attributes).toEqual([]);
    const method = { visibility: '#', name: 'm', params: 'x: number', returns: 'void' } as const;
    expect(first(addMethod(diagram, 'a', method)).methods.at(-1)).toEqual(method);
    expect(first(changeMethod(diagram, 'a', 0, { returns: 'void' })).methods[0]!.returns).toBe(
      'void',
    );
    expect(first(removeMethod(diagram, 'a', 0)).methods).toEqual([]);
  });

  it('moves a class to whole pixels and sets its package', () => {
    expect(first(moveClass(diagram, 'a', { x: 3.6, y: -0.4 })).position).toEqual({ x: 4, y: 0 });
    expect(setClassPackage(diagram, 'b', 'p').classes[1]!.package).toBe('p');
    expect(first(setClassPackage(diagram, 'a', undefined))).not.toHaveProperty('package');
  });

  it('clears positions and package sizes', () => {
    const next = clearPositions(diagram);
    expect(first(next)).not.toHaveProperty('position');
    expect(next.packages[0]).toEqual({ id: 'p', name: 'P' });
    expect(clearPositions(next)).toBe(next);
  });

  it('returns the same object when nothing changes', () => {
    const unchanged = [
      addPackage(diagram, { name: '' }),
      addClass(diagram, { name: '' }),
      addRelation(diagram, { kind: 'association', from: 'a', to: 'gone' }),
      changePackage(diagram, 'p', { name: 'P', size: { width: 9, height: 9 } }),
      changeClass(diagram, 'a', { name: '', abstract: false, notes: [] }),
      changeClass(diagram, 'gone', { name: 'X' }),
      changeRelation(diagram, 'r', { from: 'gone' }),
      changeRelation(diagram, 'r', { kind: 'association', label: '' }),
      removePackage(diagram, 'gone'),
      removeClass(diagram, 'gone'),
      removeRelation(diagram, 'gone'),
      moveClass(diagram, 'a', { x: 1.2, y: 2 }),
      setClassPackage(diagram, 'a', 'p'),
      setClassPackage(diagram, 'a', 'gone'),
      addClass(diagram, { name: 'N', package: 'gone' }),
      changeClass(diagram, 'a', { package: 'gone' }),
      changeClass(diagram, 'a', { attributes: undefined, methods: undefined }),
      addAttribute(diagram, 'gone', { visibility: '+', name: 'n', type: '' }),
      changeAttribute(diagram, 'a', 0, { name: 'id' }),
      removeAttribute(diagram, 'a', 7),
      addMethod(diagram, 'a', { visibility: '+', name: '', params: '', returns: '' }),
      changeMethod(diagram, 'a', 7, { name: 'x' }),
      removeMethod(diagram, 'b', 0),
    ];
    for (const result of unchanged) expect(result).toBe(diagram);
  });

  it('keeps the member lists of a class, which it needs', () => {
    const lists = { attributes: undefined, methods: undefined };
    expect(addClass(diagram, { name: 'N', ...lists }).classes.at(-1)).toMatchObject({
      attributes: [],
      methods: [],
    });
    expect(first(changeClass(diagram, 'a', { name: 'X', ...lists }))).toEqual({
      ...first(diagram),
      name: 'X',
    });
    expect(first(changeClass(diagram, 'a', { attributes: [] })).attributes).toEqual([]);
  });

  it('gives diagrams that can be written and read again', () => {
    let next = addClass(diagram, { name: 'C', notes: ['', 'n'], color: undefined });
    next = addRelation(next, {
      kind: 'composition',
      from: 'a',
      to: 'class-1',
      multiplicity: {},
    });
    expect(parseClassDiagram(serializeClassDiagram(next))).toEqual(next);
  });
});

describe('aligning and distributing classes', () => {
  // All classes are 160 wide; `b` has a taller card.
  const card = (id: string, x: number, y: number, extra: object = {}) => ({
    id,
    name: id.toUpperCase(),
    attributes: [],
    methods: [],
    position: { x, y },
    ...extra,
  });
  const loose: ClassDiagram = freeze({
    kind: 'class-diagram',
    version: 1,
    name: 'L',
    packages: [],
    classes: [card('a', 0, 0), card('b', 200, 90, { notes: ['x', 'y'] }), card('c', 600, 30)],
    relations: [],
  });
  const all = ['a', 'b', 'c'];
  const rects = (d: ClassDiagram) => {
    const { elements } = layoutClassDiagram(d);
    return d.classes.map((c) => elements.get(c.id)!);
  };
  const [a, b] = rects(loose);
  const bottom = Math.max(b!.y + b!.height, 30 + a!.height);

  it.each([
    ['left', 'x', [0, 0, 0]],
    ['center', 'x', [300, 300, 300]],
    ['right', 'x', [600, 600, 600]],
    ['top', 'y', [0, 0, 0]],
    ['middle', 'y', [a!.height, b!.height, a!.height].map((h) => Math.round((bottom - h) / 2))],
    ['bottom', 'y', [a!.height, b!.height, a!.height].map((h) => bottom - h)],
  ] as const)('aligns %s with the outermost class', (alignment, axis, expected) => {
    const next = alignClasses(loose, all, alignment);
    expect(rects(next).map((r) => r[axis])).toEqual(expected);
    const other = axis === 'x' ? 'y' : 'x';
    expect(rects(next).map((r) => r[other])).toEqual(rects(loose).map((r) => r[other]));
  });

  it('distributes with equal gaps between the outermost edges', () => {
    const across = distributeClasses(loose, ['c', 'a', 'b'], 'across');
    expect(rects(across).map((r) => r.x)).toEqual([0, 300, 600]);
    const down = rects(distributeClasses(loose, all, 'down'));
    const [first, last, middle] = [down[0]!, down[1]!, down[2]!];
    expect([first.y, last.y + last.height]).toEqual([0, b!.y + b!.height]);
    const gaps = [middle.y - first.y - first.height, last.y - middle.y - middle.height];
    expect(Math.abs(gaps[0]! - gaps[1]!)).toBeLessThanOrEqual(1);
  });

  it('needs two classes to align and three to distribute, and ignores other ids', () => {
    expect(alignClasses(loose, ['a', 'unknown'], 'left')).toBe(loose);
    expect(distributeClasses(loose, ['a', 'b', 'unknown'], 'across')).toBe(loose);
  });

  it('changes nothing for classes that are in line', () => {
    const next = alignClasses(loose, all, 'top');
    expect(alignClasses(next, all, 'top')).toBe(next);
  });

  it('moves classes that lie on each other afterwards', () => {
    const next = alignClasses(
      { ...loose, classes: [card('a', 0, 0), card('b', 300, 0)] },
      ['a', 'b'],
      'left',
    );
    expect(next.classes.map((c) => c.position)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]);
  });

  it('gives every class its place, so that the rest stays', () => {
    const start: ClassDiagram = {
      ...loose,
      packages: [{ id: 'p', name: 'Empty' }],
      classes: clearPositions(loose).classes,
    };
    const before = layoutClassDiagram(start).elements;
    const next = alignClasses(start, ['a', 'b'], 'left');
    const after = layoutClassDiagram(next).elements;
    expect(next.classes.every((c) => c.position)).toBe(true);
    expect(after.get('a')!.x).toBe(after.get('b')!.x);
    expect(after.get('c')).toEqual(before.get('c'));
    expect(after.get('p')).toEqual(before.get('p'));
  });

  it.each([
    ['a position and a size', { position: { x: 180, y: 40 }, size: { width: 220, height: 200 } }],
    ['a position', { position: { x: 180, y: 40 } }],
    ['a size', { size: { width: 220, height: 200 } }],
    ['neither', {}],
  ])('keeps the package of a class, which holds it, with %s', (_, box) => {
    const start: ClassDiagram = {
      ...loose,
      packages: [{ id: 'p', name: 'P', ...box }],
      classes: [card('a', 0, 0), card('b', 200, 90, { package: 'p' })],
    };
    for (const alignment of ['left', 'top', 'right', 'bottom'] as const) {
      const next = alignClasses(start, ['a', 'b'], alignment);
      expect(next.classes.map((c) => c.package)).toEqual([undefined, 'p']);
      const { elements } = layoutClassDiagram(next);
      const [p, moved] = [elements.get('p')!, elements.get('b')!];
      expect(p.x).toBeLessThanOrEqual(moved.x);
      expect(p.y).toBeLessThanOrEqual(moved.y);
      expect(p.x + p.width).toBeGreaterThanOrEqual(moved.x + moved.width);
      expect(p.y + p.height).toBeGreaterThanOrEqual(moved.y + moved.height);
    }
  });
});

describe('the packages a package can lie in', () => {
  const diagram = {
    kind: 'class-diagram',
    version: 1,
    name: 'Shop',
    packages: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B', parent: 'a' },
      { id: 'c', name: 'C', parent: 'b' },
      { id: 'd', name: 'D' },
    ],
    classes: [],
    relations: [],
  } as const;
  const ids = (id: string) => allowedPackageParents(diagram, id).map((p) => p.id);

  it('are all but itself and those inside it', () => {
    expect(ids('a')).toEqual(['d']);
    expect(ids('b')).toEqual(['a', 'd']);
    expect(ids('d')).toEqual(['a', 'b', 'c']);
  });
});

describe('the bends of relations', () => {
  const BENDS = [
    { x: 300, y: 100 },
    { x: 300, y: 250 },
  ];
  const moved = (by: number) => BENDS.map(({ x, y }) => ({ x: x + by, y }));
  const bent: ClassDiagram = freeze({
    kind: 'class-diagram',
    version: 1,
    name: 'Bent',
    packages: [],
    classes: ['a', 'b', 'c'].map((id, i) => ({
      id,
      name: id,
      attributes: [],
      methods: [],
      position: { x: 0, y: i * 300 },
    })),
    relations: [{ id: 'r', kind: 'association', from: 'a', to: 'b', bends: BENDS }],
  });
  const shifted = (diagram: ClassDiagram, by: Record<string, number>) =>
    Object.entries(by).reduce((next, [id, dx]) => {
      const { x, y } = next.classes.find((c) => c.id === id)!.position!;
      return moveClass(next, id, { x: x + dx, y });
    }, diagram);
  const bendsOf = (diagram: ClassDiagram) => diagram.relations[0]!.bends;

  it('move along when both ends move by the same distance', () => {
    const after = moveBendsAlong(bent, shifted(bent, { a: 40, b: 40 }));

    expect(bendsOf(after)).toEqual(moved(40));
  });

  it.each([
    ['only one end moves', { a: 40 }],
    ['the ends move by different distances', { a: 40, b: 41 }],
    ['another class moves', { c: 40 }],
  ])('stay when %s', (_, by) => {
    expect(bendsOf(moveBendsAlong(bent, shifted(bent, by)))).toEqual(BENDS);
  });

  it('move along when both ends are aligned by the same distance', () => {
    const offset = changeClass(bent, 'c', { position: { x: 40, y: 600 } });
    const together = alignClasses(offset, ['a', 'b', 'c'], 'right');

    expect(bendsOf(together)).toEqual(moved(40));
  });

  it('go when an end is put on another class', () => {
    expect(bendsOf(changeRelation(bent, 'r', { to: 'c' }))).toBeUndefined();
    expect(bendsOf(changeRelation(bent, 'r', { from: 'c' }))).toBeUndefined();
  });

  it.each([
    ['the kind', { kind: 'dependency' as const }],
    ['the label', { label: 'uses' }],
    ['a multiplicity', { multiplicity: { from: '1' } }],
    ['the ends to what they are', { from: 'a', to: 'b' }],
  ])('stay when %s changes', (_, changes) => {
    expect(bendsOf(changeRelation(bent, 'r', changes))).toEqual(BENDS);
  });

  it('are removed by laying out anew, also without any position', () => {
    const unplaced: ClassDiagram = {
      ...bent,
      classes: bent.classes.map((c) => ({ id: c.id, name: c.name, attributes: [], methods: [] })),
    };

    expect(bendsOf(clearPositions(unplaced))).toBeUndefined();
  });

  it('are set, moved and removed one by one', () => {
    const added = addBend(bent, 'r', 1, { x: 7.4, y: 8 });

    expect(bendsOf(added)).toEqual([BENDS[0], { x: 7, y: 8 }, BENDS[1]]);
    expect(bendsOf(moveBend(added, 'r', 0, { x: 1, y: 2 }))).toEqual([
      { x: 1, y: 2 },
      { x: 7, y: 8 },
      BENDS[1],
    ]);
    expect(bendsOf(removeBend(added, 'r', 1))).toEqual(BENDS);
    expect(removeBend(removeBend(bent, 'r', 0), 'r', 0).relations[0]).not.toHaveProperty('bends');
  });

  it('change nothing for an unknown relation or place, or a relation of a class to itself', () => {
    const own = addRelation(bent, { kind: 'association', from: 'c', to: 'c' });
    const point = { x: 1, y: 2 };

    expect(addBend(bent, 'x', 0, point)).toBe(bent);
    expect(addBend(bent, 'r', 3, point)).toBe(bent);
    expect(moveBend(bent, 'r', 2, point)).toBe(bent);
    expect(moveBend(bent, 'r', 0, BENDS[0]!)).toBe(bent);
    expect(removeBend(bent, 'r', 2)).toBe(bent);
    expect(addBend(own, own.relations[1]!.id, 0, point)).toBe(own);
  });

  it('keep both ends where they are drawn when the first one is set', () => {
    const unplaced: ClassDiagram = {
      ...bent,
      packages: [{ id: 'empty', name: 'Empty' }],
      classes: bent.classes.map((c) => ({ id: c.id, name: c.name, attributes: [], methods: [] })),
      relations: [{ id: 'r', kind: 'association', from: 'a', to: 'b' }],
    };
    const before = layoutClassDiagram(unplaced).elements;

    const after = addBend(unplaced, 'r', 0, { x: 900, y: 40 });

    const drawn = layoutClassDiagram(after).elements;
    for (const element of [...after.classes, ...after.packages]) {
      expect(drawn.get(element.id)).toEqual(before.get(element.id));
      const { x, y } = before.get(element.id)!;
      expect(element.position).toEqual({ x, y });
    }
  });
});
