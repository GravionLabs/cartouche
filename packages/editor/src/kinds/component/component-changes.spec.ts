import { layoutComponentDiagram, parseComponentDiagram } from '@gravionlabs/cartouche-uml';
import {
  addNewElement,
  alignElements,
  arrangeable,
  COMPONENT_NESTING,
  distributeElements,
  drawnLine,
  moveElements,
  moveRelationEnd,
  relate,
  removeElements,
  renameElement,
  setDirection,
  setSpacing,
} from './component-changes';
import {
  chosenParent,
  droppedElements,
  markedTarget,
  parentChoiceOf,
  putIntoParent,
} from '../nested-changes';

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

  const line = (sourceId: string, targetId: string) => {
    const found = drawnLine(diagram, { sourceId, targetId })!;
    return 'refused' in found
      ? found
      : { from: found.from.id, to: found.to.id, kinds: found.kinds };
  };

  it('offers both kinds between a component and an interface, from the component', () => {
    const expected = { from: 'leaf', to: 'api', kinds: ['provides', 'requires'] };

    expect(line('leaf', 'api')).toEqual(expected);
    expect(line('api', 'leaf')).toEqual(expected);
  });

  it('takes a line between components or packages as a dependency, in its direction', () => {
    for (const [sourceId, targetId] of [
      ['leaf', 'other'],
      ['other', 'outer'],
      ['outer', 'leaf'],
      ['leaf', 'inner'],
    ] as const) {
      expect(line(sourceId, targetId)).toEqual({
        from: sourceId,
        to: targetId,
        kinds: ['depends-on'],
      });
    }
  });

  it('says why no relation fits', () => {
    expect(line('api', 'api')).toEqual({
      refused: 'No relation between Api and Api: two interfaces cannot be related',
    });
    expect(line('outer', 'api')).toEqual({
      refused:
        'No relation between Outer and Api: a package neither provides nor requires an interface',
    });
    expect(line('api', 'outer')).toHaveProperty('refused');
    expect(line('leaf', 'leaf')).toEqual({ refused: 'Leaf cannot depend on itself' });
    expect(drawnLine(diagram, { sourceId: 'leaf', targetId: 'gone' })).toBeUndefined();
  });

  it('adds a relation and moves its ends only where the kind allows it', () => {
    const added = relate(diagram, { from: 'leaf', to: 'other', kind: 'depends-on' });
    const move = (id: string, sourceId: string, targetId: string) =>
      moveRelationEnd(added.diagram, { id, sourceId, targetId });

    expect(added.diagram.relations.at(-1)).toMatchObject({ id: added.id, kind: 'depends-on' });
    expect(move(added.id!, 'outer', 'other').relations.at(-1)).toMatchObject({ from: 'outer' });
    expect(move('uses', 'inner', 'api').relations[0]).toMatchObject({ from: 'inner' });
    expect(move('uses', 'api', 'api')).toBe(added.diagram);
    expect(move('uses', 'other', 'leaf')).toBe(added.diagram);
    expect(move(added.id!, 'leaf', 'api')).toBe(added.diagram);
    expect(move(added.id!, 'leaf', 'leaf')).toBe(added.diagram);
  });

  it('takes a choice that holds already as no change', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
    expect(setDirection(diagram, 'left-right').direction).toBe('left-right');
  });
});

const boxes = parseComponentDiagram(`kind: component-diagram
version: 1
name: Boxes
elements:
  - id: box
    type: package
    name: Box
    position: { x: 0, y: 0 }
  - id: tool
    name: Tool
    position: { x: 300, y: 0 }
  - id: one
    name: One
    position: { x: 600, y: 0 }
  - id: api
    type: interface
    name: Api
    position: { x: 900, y: 0 }
relations:
  - id: uses
    kind: requires
    from: one
    to: api
`);

const middle = (model: typeof diagram, id: string) => {
  const { x, y, width, height } = rect(model, id);
  return { x: x + width / 2, y: y + height / 2 };
};

/** A drag of the element by its middle to the point. */
const drop = (model: typeof diagram, id: string, at: { x: number; y: number }) =>
  droppedElements(COMPONENT_NESTING, model, [{ id, position: { x: at.x - 10, y: at.y - 10 }, at }]);

const parentOf = (model: typeof diagram, id: string) =>
  model.elements.find((e) => e.id === id)?.parent;

describe('elements dropped into packages and components', () => {
  it('takes into an empty package or component, which grows around it', () => {
    for (const holder of ['box', 'tool']) {
      const { diagram: next, message } = drop(boxes, 'one', middle(boxes, holder));
      const frame = rect(next, holder);
      const held = rect(next, 'one');

      expect(parentOf(next, 'one')).toBe(holder);
      expect(message).toBe(`One moved into ${holder === 'box' ? 'Box' : 'Tool'}`);
      expect(frame.x).toBeLessThan(held.x);
      expect(frame.y).toBeLessThan(held.y);
      expect(frame.x + frame.width).toBeGreaterThan(held.x + held.width);
      expect(frame.y + frame.height).toBeGreaterThan(held.y + held.height);
      expect(rect(next, 'api')).toEqual(rect(boxes, 'api'));
      expect(next.relations).toBe(boxes.relations);
    }
  });

  it('lets an element leave when dropped outside, and the parent shrinks to where it was', () => {
    const inside = drop(boxes, 'one', middle(boxes, 'box')).diagram;
    const frame = rect(inside, 'box');
    const { diagram: next, message } = drop(inside, 'one', { x: 600, y: 600 });

    expect(parentOf(next, 'one')).toBeUndefined();
    expect(message).toBe('One moved out of Box');
    expect(rect(next, 'box')).toMatchObject({ x: frame.x, y: frame.y });
    expect(rect(next, 'box').height).toBeLessThan(frame.height);
    expect(rect(next, 'tool')).toEqual(rect(boxes, 'tool'));
    expect(next.relations).toBe(boxes.relations);
  });

  it('marks no element that cannot take what is dragged', () => {
    const marked = (ids: string[], over: string) =>
      markedTarget(COMPONENT_NESTING, boxes, { ids, at: middle(boxes, over) });

    expect(marked(['one'], 'box')).toBe('box');
    expect(marked(['one'], 'tool')).toBe('tool');
    expect(marked(['one'], 'api')).toBeUndefined();
    expect(marked(['one'], 'one')).toBeUndefined();
    expect(marked(['box'], 'tool')).toBeUndefined();
    expect(marked(['box', 'one'], 'tool')).toBeUndefined();
    const nested = putIntoParent(COMPONENT_NESTING, boxes, ['one'], 'tool');
    expect(
      markedTarget(COMPONENT_NESTING, nested, { ids: ['tool'], at: middle(nested, 'one') }),
    ).toBeUndefined();
    expect(putIntoParent(COMPONENT_NESTING, nested, ['tool'], 'one')).toBe(nested);
    expect(putIntoParent(COMPONENT_NESTING, nested, ['box'], 'tool')).toBe(nested);
  });

  it('puts several together into a parent without a pointer, moving no other element', () => {
    const { diagram: next, message } = chosenParent(
      COMPONENT_NESTING,
      boxes,
      ['one', 'api'],
      'box',
    );

    expect(['one', 'api'].map((id) => parentOf(next, id))).toEqual(['box', 'box']);
    expect(message).toBe('One and Api moved into Box');
    expect(rect(next, 'tool')).toEqual(rect(boxes, 'tool'));
    expect(next.relations).toBe(boxes.relations);
  });

  it('offers only the parents that all selected elements may lie in', () => {
    const ids = (selected: string[]) =>
      parentChoiceOf(COMPONENT_NESTING, boxes, selected).parents.map(({ id }) => id);

    expect(ids(['one'])).toEqual(['box', 'tool']);
    expect(ids(['box'])).toEqual([]);
    expect(ids(['box', 'one'])).toEqual([]);
    expect(ids(['api', 'one'])).toEqual(['box', 'tool']);
  });
});
