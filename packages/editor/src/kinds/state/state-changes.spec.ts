import { layoutStateDiagram, parseStateDiagram } from '@gravionlabs/cartouche-uml';
import {
  addNewState,
  alignStates,
  ancestorsOf,
  isArranged,
  moveElements,
  placeable,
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
  it('knows the states a state lies in', () => {
    expect(ancestorsOf(diagram, 'a')).toEqual(['inner', 'outer']);
  });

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

  it('aligns only states that have a position of their own', () => {
    expect(placeable(diagram, ['outer', 'a', 'b'])).toEqual(['a', 'b']);
    const next = alignStates(diagram, ['a', 'b'], 'left');
    const at = layoutStateDiagram(next).elements;
    expect(at.get('a')!.x).toBe(at.get('b')!.x);
    expect(alignStates(diagram, ['outer', 'a'], 'left')).toBe(diagram);
  });

  it('takes a choice that holds already as no change', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
  });
});
