import { layoutStateDiagram, parseStateDiagram } from '@gravionlabs/cartouche-uml';
import {
  addNewState,
  addStateBeside,
  alignStates,
  arrangeable,
  distributeStates,
  isArranged,
  moveElements,
  setDirection,
  setSpacing,
} from './state-changes';

const diagram = parseStateDiagram(`kind: state-diagram
version: 1
name: Nested
states:
  - id: outer
    name: Outer
  - id: inner
    name: Inner
    parent: outer
  - id: a
    name: A
    parent: inner
  - id: b
    name: State
`);

describe('changes of a state diagram', () => {
  it('moves the states however deep inside a moved state', () => {
    const at = layoutStateDiagram(diagram).elements;
    const { x, y } = at.get('outer')!;

    const next = moveElements(diagram, [{ id: 'outer', position: { x: x + 10, y: y + 5 } }]);

    expect(next.states.find((s) => s.id === 'a')!.position).toEqual({
      x: at.get('a')!.x + 10,
      y: at.get('a')!.y + 5,
    });
    expect(next.states.filter((s) => s.position).map((s) => s.id)).toEqual(['a', 'b']);
    expect(isArranged(next)).toBe(true);
  });

  it('gives a new state a name no state has', () => {
    const { diagram: next, id } = addNewState(diagram);
    expect(next.states.find((s) => s.id === id)!.name).toBe('State2');
  });

  it('aligns and distributes states of the same parent only', () => {
    expect(arrangeable(diagram, ['outer', 'b'])).toEqual(['outer', 'b']);
    // What lies in a selected state moves with it.
    expect(arrangeable(diagram, ['outer', 'inner', 'a'])).toEqual(['outer']);
    expect(arrangeable(diagram, ['a', 'b'])).toEqual([]);
    expect(alignStates(diagram, ['a', 'b'], 'left')).toBe(diagram);
    expect(distributeStates(diagram, ['outer', 'b'], 'across')).toBe(diagram);
  });

  it('aligns a state with others inside, which move with it', () => {
    const next = alignStates(diagram, ['outer', 'b'], 'left');

    const at = layoutStateDiagram(next).elements;
    expect(at.get('outer')!.x).toBe(at.get('b')!.x);
    const before = layoutStateDiagram(diagram).elements;
    expect(at.get('a')!.x - at.get('outer')!.x).toBe(before.get('a')!.x - before.get('outer')!.x);
  });

  it('adds a state beside another in the same parent, over nothing', () => {
    const { diagram: next, id } = addStateBeside(diagram, 'a');

    const added = next.states.find((s) => s.id === id)!;
    expect(added).toMatchObject({ name: 'State2', parent: 'inner' });
    const at = layoutStateDiagram(next).elements;
    const [outer, other] = [at.get('outer')!, at.get('b')!];
    expect(
      outer.x + outer.width <= other.x ||
        outer.x >= other.x + other.width ||
        outer.y + outer.height <= other.y ||
        outer.y >= other.y + other.height,
    ).toBe(true);
    expect(at.get('b')).toEqual(layoutStateDiagram(diagram).elements.get('b'));
  });

  it('takes a choice that holds already as no change', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
  });
});
