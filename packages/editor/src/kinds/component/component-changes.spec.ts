import { layoutComponentDiagram, parseComponentDiagram } from '@gravionlabs/cartouche-uml';
import {
  addNewElement,
  alignElements,
  arrangeable,
  distributeElements,
  moveElements,
  removeElements,
  renameElement,
  setDirection,
  setSpacing,
} from './component-changes';

const diagram = parseComponentDiagram(`kind: component-diagram
version: 1
name: Shop
elements:
  - id: outer
    type: package
    name: Outer
  - id: inner
    name: Inner
    parent: outer
  - id: leaf
    name: Leaf
    parent: inner
  - id: other
    name: Other
    position: { x: 600, y: 0 }
  - id: api
    type: interface
    name: Api
    position: { x: 600, y: 200 }
relations:
  - id: uses
    kind: requires
    from: other
    to: api
`);

const rect = (model: typeof diagram, id: string) => layoutComponentDiagram(model).elements.get(id)!;

describe('changes of a component diagram', () => {
  it('moves the elements however deep inside a moved one', () => {
    const { x, y } = rect(diagram, 'outer');
    const next = moveElements(diagram, [{ id: 'outer', position: { x: x + 100, y: y + 50 } }]);

    for (const id of ['outer', 'inner', 'leaf']) {
      expect(rect(next, id)).toMatchObject({
        x: rect(diagram, id).x + 100,
        y: rect(diagram, id).y + 50,
      });
    }
    expect(rect(next, 'other')).toEqual(rect(diagram, 'other'));
  });

  it('stores nothing for a move to where an element is', () => {
    const { x, y } = rect(diagram, 'leaf');

    expect(moveElements(diagram, [{ id: 'leaf', position: { x, y } }])).toBe(diagram);
  });

  it('gives a new element of each type a name no element has', () => {
    const first = addNewElement(diagram);
    const second = addNewElement(first.diagram);

    expect(first.diagram.elements.at(-1)).toMatchObject({ type: 'component', name: 'Component' });
    expect(second.diagram.elements.at(-1)).toMatchObject({ name: 'Component2' });
    expect(addNewElement(diagram, 'interface').diagram.elements.at(-1)).toMatchObject({
      type: 'interface',
      name: 'Interface',
    });
  });

  it('removes an element with those inside and their relations, and a relation alone', () => {
    expect(removeElements(diagram, ['outer']).elements.map(({ id }) => id)).toEqual([
      'other',
      'api',
    ]);
    expect(removeElements(diagram, ['api']).relations).toEqual([]);
    expect(removeElements(diagram, ['uses'])).toMatchObject({
      elements: diagram.elements,
      relations: [],
    });
    expect(removeElements(diagram, [])).toBe(diagram);
  });

  it('keeps the name when the new one is empty', () => {
    expect(renameElement(diagram, 'other', ' ')).toBe(diagram);
  });

  it('aligns and distributes elements of the same parent only', () => {
    expect(arrangeable(diagram, ['leaf', 'other'])).toEqual([]);
    expect(arrangeable(diagram, ['outer', 'leaf', 'other'])).toEqual(['outer', 'other']);
    expect(alignElements(diagram, ['leaf', 'other'], 'left')).toBe(diagram);
    expect(distributeElements(diagram, ['other', 'api'], 'across')).toBe(diagram);

    const next = alignElements(diagram, ['other', 'api'], 'top');

    expect(rect(next, 'api').y).toBe(rect(next, 'other').y);
  });

  it('takes a choice that holds already as no change', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
    expect(setDirection(diagram, 'left-right').direction).toBe('left-right');
  });
});
