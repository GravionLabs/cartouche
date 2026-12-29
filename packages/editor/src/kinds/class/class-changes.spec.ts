import type { Rect } from '@gravionlabs/cartouche-format';
import { classDiagramKind } from '@gravionlabs/cartouche-uml';
import {
  addClassBeside,
  addNewClass,
  moveElements,
  nudgeClass,
  removeElements,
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

  it('keeps a reference to an unknown package unless the class is dropped into one', () => {
    const diagram = {
      ...empty,
      classes: [{ id: 'a', name: 'A', package: 'gone', attributes: [], methods: [] }],
    };

    const moved = moveElements(diagram, [{ id: 'a', position: { x: 50, y: 50 } }]);

    expect(moved.classes[0]).toMatchObject({ package: 'gone', position: { x: 50, y: 50 } });
  });
});
