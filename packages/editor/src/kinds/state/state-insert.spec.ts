// Inserting a state into a transition.
import { overlaps } from '@gravionlabs/cartouche-format';
import { layoutStateDiagram, parseStateDiagram } from '@gravionlabs/cartouche-uml';
import { INSERT_TYPES, insertState } from './state-changes';

const diagram = (positioned = false) =>
  parseStateDiagram(`kind: state-diagram
version: 1
name: Door
states:
  - { id: house, name: House }
  - { id: open, name: Open, parent: house${positioned ? ', position: { x: 40, y: 60 }' : ''} }
  - { id: shut, name: Shut, parent: house${positioned ? ', position: { x: 40, y: 360 }' : ''} }
  - { id: away, name: Away${positioned ? ', position: { x: 500, y: 60 }' : ''} }
transitions:
  - { id: close, from: open, to: shut, trigger: push }
  - { id: leave, from: shut, to: away }
`);

const at = { x: 100, y: 220 };

describe('insertState', () => {
  it('leads the transition to the new state and a new one on, in the parent of both ends', () => {
    const { diagram: next, id } = insertState(diagram(), 'close', { type: 'state', at });

    expect(next.states.at(-1)).toEqual({ id, type: 'state', name: 'State', parent: 'house' });
    expect(next.transitions[0]).toEqual({ id: 'close', from: 'open', to: id, trigger: 'push' });
    expect(next.transitions.at(-1)).toMatchObject({ from: id, to: 'shut' });
    expect(next.transitions.at(-1)!.trigger).toBeUndefined();
  });

  it('gives it no parent when the ends share none', () => {
    const { diagram: next } = insertState(diagram(), 'leave', { type: 'choice', at });

    expect(next.states.at(-1)!.parent).toBeUndefined();
  });

  const middleOf = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });

  it('places its middle on that of the line where that is free', () => {
    const before = diagram(true);
    const old = layoutStateDiagram(before).elements;
    const middle = { x: middleOf(old.get('open')!).x, y: 220 };

    const { diagram: next, id } = insertState(before, 'close', { type: 'state', at: middle });

    const now = layoutStateDiagram(next).elements;
    expect(middleOf(now.get(id!)!)).toEqual(middle);
    for (const of of ['open', 'shut', 'away']) expect(now.get(of)).toEqual(old.get(of));
    expect(next.states.at(-1)!.position).toBeDefined();
  });

  it('moves it off a state in the middle of the line, which stays', () => {
    const plain = diagram(true);
    const before = {
      ...plain,
      states: [
        ...plain.states,
        { ...plain.states[1]!, id: 'ajar', name: 'Ajar', position: { x: 40, y: 210 } },
      ],
    };
    const old = layoutStateDiagram(before).elements;

    const { diagram: next, id } = insertState(before, 'close', {
      type: 'state',
      at: middleOf(old.get('ajar')!),
    });

    const now = layoutStateDiagram(next).elements;
    for (const of of ['open', 'shut', 'away', 'ajar']) {
      expect(now.get(of)).toEqual(old.get(of));
      expect(overlaps(now.get(id!)!, now.get(of)!)).toBe(false);
    }
  });

  it('offers no end, and changes nothing for a transition that is not there', () => {
    const before = diagram();

    expect(INSERT_TYPES).toEqual(['state', 'choice', 'fork']);
    expect(insertState(before, 'gone', { type: 'state', at })).toEqual({ diagram: before });
  });
});
