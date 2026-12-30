import { type Rect, SPACING_GAPS } from '@gravionlabs/cartouche-format';
import { classDiagramKind, clearPositions } from '@gravionlabs/cartouche-uml';
import { putIntoParent } from '../nested-changes';
import {
  addClassAt,
  addClassBeside,
  addNewClass,
  moveElements,
  nudgeClass,
  removeElements,
  markedPackage,
  packageDropText,
  isArranged,
  PACKAGE_NESTING,
} from './class-changes';

describe('class diagram changes', () => {
  const empty = classDiagramKind.create('Empty');

  it('gives each new class a free name', () => {
    const first = addNewClass(empty);
    const second = addNewClass(first.diagram);

    expect(second.diagram.classes.map((c) => c.name)).toEqual(['Class', 'Class2']);
    expect(second.id).toBe(second.diagram.classes[1]!.id);
  });

  const aClass = (id: string, x: number, y: number, within?: string) => ({
    id,
    name: id,
    ...(within ? { package: within } : {}),
    position: { x, y },
    attributes: [],
    methods: [],
  });
  const overlap = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it('adds a class below when a neighboring package is in the way to the right', () => {
    const diagram = {
      ...empty,
      packages: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      classes: [
        { id: 'one', name: 'One', package: 'a', attributes: [], methods: [] },
        { id: 'two', name: 'Two', package: 'b', attributes: [], methods: [] },
        { id: 'three', name: 'Three', attributes: [], methods: [] },
      ],
    };
    const row = moveElements(diagram, [
      { id: 'a', position: { x: 0, y: 0 } },
      { id: 'b', position: { x: 240, y: 0 } },
      { id: 'three', position: { x: 480, y: 32 } },
    ]);
    const before = classDiagramKind.layout(row).elements;

    const { diagram: next, id } = addClassBeside(row, 'one');

    const after = classDiagramKind.layout(next).elements;
    expect(after.get(id!)!.x).toBe(before.get('one')!.x);
    expect(after.get(id!)!.y).toBeGreaterThan(before.get('one')!.y);
    for (const other of ['b', 'two', 'three']) {
      expect(after.get(other)).toEqual(before.get(other));
      expect(overlap(after.get('a')!, after.get(other)!)).toBe(false);
    }
  });

  const sized = (width: number, height: number) => ({
    ...empty,
    packages: [{ id: 'a', name: 'A', position: { x: 0, y: 0 }, size: { width, height } }],
    classes: [aClass('one', 40, 60, 'a')],
  });

  it('adds a class inside a package with a given size when there is room', () => {
    const { diagram, id } = addClassBeside(sized(260, 200), 'one');

    expect(diagram.classes.at(-1)!.position).toEqual({ x: 40, y: 134 });
    expect(diagram.packages).toEqual(sized(260, 200).packages);
    expect(nudgeClass(diagram, id!, { x: 20, y: 0 }).classes.at(-1)!.package).toBe('a');
  });

  it('enlarges a package with a given size without room', () => {
    const { diagram, id } = addClassBeside(sized(220, 120), 'one');

    const after = classDiagramKind.layout(diagram).elements;
    const box = after.get('a')!;
    const added = after.get(id!)!;
    expect(added.y).toBe(60);
    expect(box.width).toBe(added.x + added.width + 24);
    expect(box.height).toBe(120);
  });

  describe('a class added where a line was let go', () => {
    // A package in a package, a class in each, and one outside of both.
    const nested = {
      ...empty,
      packages: [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, size: { width: 800, height: 600 } },
        {
          id: 'b',
          name: 'B',
          parent: 'a',
          position: { x: 400, y: 100 },
          size: { width: 360, height: 400 },
        },
      ],
      classes: [aClass('one', 40, 60, 'a'), aClass('two', 440, 160, 'b'), aClass('out', 1000, 0)],
    };
    const rects = (diagram: Parameters<typeof classDiagramKind.layout>[0]) =>
      classDiagramKind.layout(diagram).elements;
    const add = (at: { x: number; y: number }, gap?: number) =>
      addClassAt(nested, { sourceId: 'out', at, kind: 'dependency', ...(gap && { gap }) });

    it.each([
      ['the inner package', { x: 560, y: 380 }, 'b'],
      ['the outer package', { x: 180, y: 380 }, 'a'],
      ['no package', { x: 1100, y: 400 }, undefined],
    ])('lies in %s under the pointer, its middle there', (_, at, within) => {
      const { diagram, id } = add(at);

      const added = diagram.classes.at(-1)!;
      expect(added).toMatchObject({ id, name: 'Class' });
      expect(added.package).toBe(within);
      expect(diagram.relations).toMatchObject([{ kind: 'dependency', from: 'out', to: id }]);
      const box = rects(diagram).get(id!)!;
      expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThanOrEqual(1);
      expect(diagram.packages).toEqual(nested.packages);
    });

    it('moves on from a class it would cover, and moves no other one', () => {
      const covered = rects(nested).get('two')!;
      const { diagram, id } = add({ x: covered.x + 10, y: covered.y + 10 });

      const after = rects(diagram);
      for (const other of ['one', 'two', 'out']) {
        expect(after.get(other)).toEqual(rects(nested).get(other));
        expect(overlap(after.get(id!)!, after.get(other)!)).toBe(false);
      }
      expect(diagram.classes.at(-1)!.package).toBe('b');
    });

    it('covers no package beside the one it lies in', () => {
      const beside = {
        ...empty,
        packages: [
          { id: 'a', name: 'A', position: { x: 0, y: 0 }, size: { width: 300, height: 300 } },
          { id: 'b', name: 'B', position: { x: 320, y: 0 }, size: { width: 300, height: 300 } },
        ],
        classes: [aClass('one', 40, 60, 'a')],
      };
      const at = { x: 296, y: 200 };

      const { diagram, id } = addClassAt(beside, { sourceId: 'one', at, kind: 'association' });

      const after = classDiagramKind.layout(diagram).elements;
      expect(diagram.classes.at(-1)!.package).toBe('a');
      expect(overlap(after.get(id!)!, after.get('b')!)).toBe(false);
      expect(overlap(after.get('a')!, after.get('b')!)).toBe(false);
    });

    it('lies on the grid with a gap', () => {
      const { x, y } = add({ x: 1103, y: 407 }, 20).diagram.classes.at(-1)!.position!;

      expect([Math.abs(x % 20), Math.abs(y % 20)]).toEqual([10, 10]);
    });

    const snug = (width: number, height: number, attributes: number) => ({
      ...empty,
      packages: [{ id: 'a', name: 'A', position: { x: 0, y: 0 }, size: { width, height } }],
      classes: [
        {
          ...aClass('one', 24, 48, 'a'),
          attributes: Array.from({ length: attributes }, (_, i) => ({
            visibility: '+' as const,
            name: `value${i}`,
            type: 'int',
          })),
        },
        aClass('out', 1000, 0),
      ],
    });
    const inner = {
      ...snug(240, 130, 0),
      packages: [
        ...snug(400, 300, 0).packages,
        {
          id: 'b',
          name: 'B',
          parent: 'a',
          position: { x: 24, y: 120 },
          size: { width: 240, height: 130 },
        },
      ],
    };

    it.each([
      ['a class of a snug package', snug(240, 130, 0), { x: 104, y: 98 }],
      ['a tall class of a package', snug(240, 240, 4), { x: 80, y: 176 }],
      ['a package inside', inner, { x: 200, y: 110 }],
    ])('covers not %s', (_, diagram, at) => {
      const before = rects(diagram);

      const { diagram: next, id } = addClassAt(diagram, {
        sourceId: 'out',
        at,
        kind: 'association',
      });

      const after = rects(next);
      expect(next.classes.at(-1)!.package).toBe('a');
      for (const other of [...diagram.classes, ...diagram.packages.slice(1)]) {
        expect(after.get(other.id)).toEqual(before.get(other.id));
        expect(overlap(after.get(id!)!, after.get(other.id)!)).toBe(false);
      }
    });

    it('is not added without its relation', () => {
      const result = addClassAt(nested, {
        sourceId: 'gone',
        at: { x: 1, y: 1 },
        kind: 'association',
      });

      expect(result.diagram).toBe(nested);
      expect(result.id).toBeUndefined();
    });
  });

  it('returns the diagram it got for unknown elements', () => {
    expect(moveElements(empty, [{ id: 'gone', position: { x: 1, y: 1 } }])).toBe(empty);
    expect(removeElements(empty, ['gone'])).toBe(empty);
  });

  it('moves the classes of a moved package by the same distance', () => {
    const diagram = {
      ...empty,
      packages: [
        { id: 'p', name: 'P', position: { x: 0, y: 0 }, size: { width: 400, height: 300 } },
      ],
      classes: [
        {
          id: 'a',
          name: 'A',
          package: 'p',
          position: { x: 24, y: 48 },
          attributes: [],
          methods: [],
        },
        { id: 'b', name: 'B', position: { x: 600, y: 0 }, attributes: [], methods: [] },
      ],
    };

    const moved = moveElements(diagram, [{ id: 'p', position: { x: 0, y: 300 } }]);

    expect(moved.classes.map((c) => c.position)).toEqual([
      { x: 24, y: 348 },
      { x: 600, y: 0 },
    ]);
    expect(moved.classes[0]!.package).toBe('p');
  });

  it('keeps the package around a package when it is moved, and when the one around is removed', () => {
    const diagram = {
      ...empty,
      packages: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B', parent: 'a' },
        { id: 'c', name: 'C', parent: 'b' },
      ],
    };

    const moved = moveElements(diagram, [{ id: 'b', position: { x: 900, y: 40 } }]);
    const saved = classDiagramKind.parse(classDiagramKind.serialize(moved)).model;
    expect(saved.packages.map((p) => p.parent)).toEqual([undefined, 'a', 'b']);

    const removed = removeElements(moved, ['b']);
    expect(removed.packages.map(({ id, parent }) => [id, parent])).toEqual([
      ['a', undefined],
      ['c', 'a'],
    ]);
  });

  describe('with packages in packages', () => {
    const at = (x: number, y: number) => ({ position: { x, y } });
    // Outer holds inner and `loose`, inner holds deep, deep holds `k`; `free` is in none.
    const nested = {
      ...empty,
      packages: [
        { id: 'deep', name: 'Deep', parent: 'inner', ...at(48, 64) },
        { id: 'inner', name: 'Inner', parent: 'outer', ...at(24, 32) },
        { id: 'outer', name: 'Outer', ...at(0, 0) },
      ],
      classes: [
        aClass('k', 72, 96, 'deep'),
        aClass('loose', 400, 32, 'outer'),
        aClass('free', 1000, 0),
      ],
    };
    const rects = (diagram: typeof nested | ReturnType<typeof moveElements>) => {
      const { elements } = classDiagramKind.layout(diagram);
      return (id: string) => elements.get(id)!;
    };

    it('moves everything that lies in a moved package, and nothing else', () => {
      const before = rects(nested);

      const moved = moveElements(nested, [{ id: 'inner', position: { x: 24, y: 332 } }]);

      const after = rects(moved);
      for (const id of ['inner', 'deep', 'k']) {
        expect(after(id)).toEqual({ ...before(id), y: before(id).y + 300 });
      }
      expect(after('loose')).toEqual(before('loose'));
      expect(moved.packages.map((p) => p.parent)).toEqual(['inner', 'outer', undefined]);
      expect(moved.classes.map((c) => c.package)).toEqual(['deep', 'outer', undefined]);
    });

    it('moves by the same distance what is reported and what is not', () => {
      const before = rects(nested);

      const moved = moveElements(nested, [
        { id: 'outer', position: { x: 500, y: 0 } },
        { id: 'deep', position: { x: 548, y: 64 } },
      ]);

      for (const id of ['outer', 'inner', 'deep', 'k', 'loose']) {
        expect(rects(moved)(id)).toEqual({ ...before(id), x: before(id).x + 500 });
      }
    });

    it('keeps the shape of a package that is drawn beyond its own corner', () => {
      const wide = {
        ...nested,
        packages: nested.packages.map((p) =>
          p.id === 'outer' ? { ...p, ...at(100, 100), size: { width: 700, height: 500 } } : p,
        ),
      };
      const before = rects(wide)('outer');
      expect(before).toEqual({ x: 0, y: 0, width: 800, height: 600 });

      const moved = moveElements(wide, [{ id: 'outer', position: { x: 50, y: 0 } }]);

      expect(rects(moved)('outer')).toEqual({ ...before, x: 50 });
    });

    it.each([
      ['free', 80, 100, 'deep'],
      ['loose', 80, 100, 'deep'],
      ['k', 400, 150, 'outer'],
      ['k', 1000, 300, undefined],
    ])('puts %s, dropped at %i, %i, into the innermost package there: %s', (id, x, y, target) => {
      const moved = moveElements(nested, [{ id, position: { x, y } }]);

      expect(moved.classes.find((c) => c.id === id)!.package).toBe(target);
    });

    /** As a drag with the pointer that lets go in the middle of the head of `over`, or far off. */
    const drop = (ids: readonly string[], over: string | undefined) => {
      const rect = rects(nested);
      const at = over
        ? { x: rect(over).x + rect(over).width / 2, y: rect(over).y + 5 }
        : { x: 5000, y: 5000 };
      return ids.map((id) => ({
        id,
        position: { x: rect(id).x + 2000, y: rect(id).y },
        at,
      }));
    };
    const parents = (diagram: ReturnType<typeof moveElements>) =>
      Object.fromEntries([
        ...diagram.packages.map((p) => [p.id, p.parent]),
        ...diagram.classes.map((c) => [c.id, c.package]),
      ]);
    const was = parents(nested);

    it.each([
      ['into another package', ['deep'], 'outer', { deep: 'outer' }],
      ['out, into the one around', ['deep'], 'outer', { deep: 'outer' }],
      ['out of all', ['inner'], undefined, { inner: undefined }],
      ['with a class into a package', ['deep', 'free'], 'inner', { deep: 'inner', free: 'inner' }],
      ['with what lies in it', ['inner', 'k'], undefined, { inner: undefined }],
      ['not into itself', ['inner'], 'inner', { inner: 'outer' }],
      ['not into one inside it', ['inner'], 'deep', { inner: 'outer' }],
    ])('drops a package %s', (_, ids, over, changed) => {
      expect(parents(moveElements(nested, drop(ids, over)))).toEqual({ ...was, ...changed });
    });

    it('leaves a package where it is in when it is moved without a pointer', () => {
      const moved = moveElements(nested, [{ id: 'deep', position: { x: 3000, y: 0 } }]);

      expect(parents(moved)).toEqual(was);
    });

    it('marks only what would take a dragged package, and says where it goes', () => {
      const at = drop(['deep'], 'outer')[0]!.at;

      expect(markedPackage(nested, { ids: ['deep'], at })).toBe('outer');
      expect(markedPackage(nested, { ids: ['k'], at })).toBeUndefined();
      expect(markedPackage(nested, { ids: ['inner'], at })).toBeUndefined();
      expect(packageDropText(nested, drop(['deep'], 'outer'))).toBe('Deep moved into Outer');
      expect(packageDropText(nested, drop(['inner'], undefined))).toBe('Inner moved out of Outer');
      expect(packageDropText(nested, drop(['inner'], 'deep'))).toBeUndefined();
      expect(packageDropText(nested, drop(['free'], 'outer'))).toBeUndefined();
    });

    it('adds a class beside one in an inner package without covering what is beside the outer', () => {
      const crowded = { ...nested, classes: [nested.classes[0]!, aClass('free', 330, 60)] };
      const before = rects(crowded);

      const { diagram, id } = addClassBeside(crowded, 'k');

      const after = rects(diagram);
      expect(diagram.classes.at(-1)!.package).toBe('deep');
      expect(after(id!).y).toBeGreaterThan(before('k').y);
      expect(after('free')).toEqual(before('free'));
      expect(overlap(after('outer'), after('free'))).toBe(false);
    });
  });

  it('keeps a reference to an unknown package unless the class is dropped into one', () => {
    const diagram = {
      ...empty,
      classes: [{ id: 'a', name: 'A', package: 'gone', attributes: [], methods: [] }],
    };

    const moved = moveElements(diagram, [{ id: 'a', position: { x: 50, y: 50 } }]);

    expect(moved.classes[0]).toMatchObject({ package: 'gone', position: { x: 50, y: 50 } });
  });
});

describe('the bends of relations in the editor', () => {
  const bends = [{ x: 500, y: 200 }];
  const bent = {
    ...classDiagramKind.create('Bent'),
    packages: [{ id: 'p', name: 'P' }],
    classes: ['a', 'b'].map((id, i) => ({
      id,
      name: id,
      package: 'p',
      position: { x: 40, y: 60 + i * 300 },
      attributes: [],
      methods: [],
    })),
    relations: [{ id: 'r', kind: 'association' as const, from: 'a', to: 'b', bends }],
  };
  const rects = classDiagramKind.layout(bent).elements;
  const by = (id: string, dx: number) => {
    const { x, y } = rects.get(id)!;
    return { id, position: { x: x + dx, y } };
  };

  it.each([
    ['a selection', [by('a', 30), by('b', 30)]],
    ['their package', [by('p', 30)]],
  ])('move with both ends, moved as %s', (_, moves) => {
    const after = moveElements(bent, moves);

    expect(after.relations[0]!.bends).toEqual([{ x: 530, y: 200 }]);
  });

  it('stay when one end is moved', () => {
    expect(nudgeClass(bent, 'a', { x: 30, y: 0 }).relations[0]!.bends).toEqual(bends);
  });

  it('move with two classes that are taken out of their package together', () => {
    // Side by side, as far apart as they are set down, so that both go equally far.
    const x = 40 + rects.get('a')!.width + SPACING_GAPS.normal.node;
    const row = {
      ...bent,
      classes: [bent.classes[0]!, { ...bent.classes[1]!, position: { x, y: 60 } }],
    };

    const after = putIntoParent(PACKAGE_NESTING, row, ['a', 'b'], undefined);

    const [a, b] = after.classes.map((c, i) => ({
      x: c.position!.x - row.classes[i]!.position.x,
      y: c.position!.y - row.classes[i]!.position.y,
    }));
    expect(a).toEqual(b);
    expect(a).not.toEqual({ x: 0, y: 0 });
    expect(after.relations[0]!.bends).toEqual([{ x: 500 + a!.x, y: 200 + a!.y }]);
  });

  it('are reason enough to lay out anew, without any position', () => {
    const unplaced = clearPositions(bent);

    expect(isArranged(unplaced)).toBe(false);
    expect(isArranged({ ...unplaced, relations: bent.relations })).toBe(true);
  });
});
