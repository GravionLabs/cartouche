import { classDiagramKind } from '@gravionlabs/cartouche-uml';
import { addNewClass, moveElements, removeElements } from './class-changes';

describe('class diagram changes', () => {
  const empty = classDiagramKind.create('Empty');

  it('gives each new class a free name', () => {
    const first = addNewClass(empty);
    const second = addNewClass(first.diagram);

    expect(second.diagram.classes.map((c) => c.name)).toEqual(['Class', 'Class2']);
    expect(second.id).toBe(second.diagram.classes[1]!.id);
  });

  it('returns the diagram it got for unknown elements', () => {
    expect(moveElements(empty, [{ id: 'gone', position: { x: 1, y: 1 } }])).toBe(empty);
    expect(removeElements(empty, ['gone'])).toBe(empty);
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
