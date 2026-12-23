import { describe, expect, it } from 'vitest';
import {
  addState,
  addTransition,
  allowedStateParents,
  changeState,
  changeTransition,
  clearStatePositions,
  moveState,
  moveTransition,
  removeState,
  removeTransition,
  setStateDirection,
  setStateParent,
  setStateSpacing,
  type StateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';

const at = (x: number, y: number) => ({ x, y });

/** `open` holds `unpaid`, which holds `late`; `start` leads to `unpaid`, `open` to `end`. */
const diagram: StateDiagram = {
  ...stateDiagramKind.create('Order'),
  states: [
    { id: 'start', type: 'initial', position: at(0, 0) },
    { id: 'open', type: 'state', name: 'Open' },
    { id: 'unpaid', type: 'state', name: 'Unpaid', parent: 'open' },
    { id: 'late', type: 'state', name: 'Late', parent: 'unpaid', position: at(10, 20) },
    { id: 'end', type: 'final' },
    { id: 'done', type: 'state', name: 'Done', position: at(100, 100) },
  ],
  transitions: [
    { id: 'create', from: 'start', to: 'unpaid' },
    { id: 'cancel', from: 'open', to: 'end', trigger: 'cancel' },
    { id: 'finish', from: 'done', to: 'end' },
  ],
};
const get = (d: StateDiagram, id: string) => d.states.find((s) => s.id === id);
const ids = (d: StateDiagram) => d.states.map((s) => s.id);

describe('edits of a state diagram', () => {
  it('adds states with readable and unique ids', () => {
    let next = addState(diagram, { name: 'Ärger & Co.' });
    expect(next.states.at(-1)).toEqual({ id: 'arger-co', type: 'state', name: 'Ärger & Co.' });
    next = addState(next, { name: 'Open' });
    expect(next.states.at(-1)!.id).toBe('open-2');
    next = addState(next, { type: 'final' });
    expect(next.states.at(-1)).toEqual({ id: 'final', type: 'final' });
  });

  it('adds a state into another, which loses its position', () => {
    const next = addState(diagram, { name: 'Sent', parent: 'done' });
    expect(get(next, 'sent')!.parent).toBe('done');
    expect(get(next, 'done')!.position).toBeUndefined();
  });

  it('adds no state without name or in no state', () => {
    expect(addState(diagram, {})).toBe(diagram);
    expect(addState(diagram, { name: 'A', parent: 'x' })).toBe(diagram);
    expect(addState(diagram, { name: 'A', parent: 'start' })).toBe(diagram);
  });

  it('changes a state', () => {
    const next = changeState(diagram, 'open', { name: 'Active', entry: 'go' });
    expect(get(next, 'open')).toEqual({ id: 'open', type: 'state', name: 'Active', entry: 'go' });
    expect(get(changeState(next, 'open', { entry: '' }), 'open')!.entry).toBeUndefined();
    expect(changeState(diagram, 'open', { name: '' })).toBe(diagram);
    expect(changeState(diagram, 'open', { name: 'Open', entry: undefined })).toBe(diagram);
    expect(changeState(diagram, 'x', { name: 'A' })).toBe(diagram);
    expect(changeState(diagram, 'start', { type: 'state' })).toBe(diagram);
    expect(get(changeState(diagram, 'start', { type: 'state', name: 'A' }), 'start')!.type).toBe(
      'state',
    );
    expect(get(changeState(diagram, 'open', { type: 'final', name: '' }), 'open')!.name).toBe(
      undefined,
    );
  });

  it('moves a state with those in it', () => {
    const next = moveState(diagram, 'open', at(5, 5), new Map([['unpaid', at(0, 0)]]));
    expect(get(next, 'late')!.position).toEqual(at(15, 25));
    // Neither of the two holders gets a position.
    expect(get(next, 'open')!.position).toBeUndefined();
    expect(get(next, 'unpaid')!.position).toBeUndefined();
    expect(get(next, 'done')).toBe(get(diagram, 'done'));
  });

  it('moves a state without position from the place it is drawn at', () => {
    const next = moveState(diagram, 'end', at(1.4, 2), new Map([['end', at(10, 10)]]));
    expect(get(next, 'end')!.position).toEqual(at(11, 12));
    expect(moveState(diagram, 'end', at(1, 1))).toBe(diagram);
    expect(moveState(diagram, 'done', at(0, 0))).toBe(diagram);
    expect(moveState(diagram, 'done', at(NaN, 0))).toBe(diagram);
    expect(moveState(diagram, 'x', at(1, 1))).toBe(diagram);
  });

  it('puts a state into another and takes it out', () => {
    const inside = setStateParent(diagram, 'late', 'done');
    expect(get(inside, 'late')).toMatchObject({ parent: 'done', position: at(10, 20) });
    expect(get(inside, 'done')!.position).toBeUndefined();
    const out = setStateParent(inside, 'late', undefined);
    expect(get(out, 'late')!.parent).toBeUndefined();
  });

  it('makes no circle of parents and no pseudostate a parent', () => {
    expect(setStateParent(diagram, 'open', 'open')).toBe(diagram);
    expect(setStateParent(diagram, 'open', 'late')).toBe(diagram);
    expect(setStateParent(diagram, 'late', 'end')).toBe(diagram);
    expect(setStateParent(diagram, 'late', 'x')).toBe(diagram);
    expect(setStateParent(diagram, 'late', 'unpaid')).toBe(diagram);
  });

  it('offers as parent what it accepts as one', () => {
    for (const { id } of diagram.states) {
      const allowed = allowedStateParents(diagram, id).map((s) => s.id);
      for (const parent of ids(diagram)) {
        const holds = get(diagram, id)!.parent === parent;
        const accepted = setStateParent(diagram, id, parent) !== diagram;
        expect(allowed.includes(parent), `${id} in ${parent}`).toBe(accepted || holds);
      }
    }
    expect(allowedStateParents(diagram, 'open').map((s) => s.id)).toEqual(['done']);
    expect(allowedStateParents(diagram, 'x')).toEqual([]);
  });

  it('removes a state with those in it and their transitions', () => {
    const next = removeState(diagram, 'open');
    expect(ids(next)).toEqual(['start', 'end', 'done']);
    expect(next.transitions.map((t) => t.id)).toEqual(['finish']);
    expect(removeState(diagram, 'x')).toBe(diagram);
  });

  it('adds, changes, moves and removes transitions', () => {
    const added = addTransition(diagram, { from: 'late', to: 'done', trigger: 'pay', guard: '' });
    expect(added.transitions.at(-1)).toEqual({
      id: 'late-done',
      from: 'late',
      to: 'done',
      trigger: 'pay',
    });
    expect(addTransition(added, { from: 'late', to: 'done' }).transitions.at(-1)!.id).toBe(
      'late-done-2',
    );
    for (const [from, to] of [
      ['x', 'done'],
      ['done', 'x'],
      ['end', 'done'],
      ['done', 'start'],
    ] as const) {
      expect(addTransition(diagram, { from, to })).toBe(diagram);
      expect(changeTransition(diagram, 'finish', { from, to })).toBe(diagram);
    }
    expect(changeTransition(diagram, 'finish', { action: 'log' }).transitions[2]!.action).toBe(
      'log',
    );
    expect(changeTransition(diagram, 'finish', { to: undefined })).toBe(diagram);
    expect(moveTransition(diagram, 'finish', 0).transitions[0]!.id).toBe('finish');
    expect(moveTransition(diagram, 'finish', 3)).toBe(diagram);
    expect(removeTransition(diagram, 'finish').transitions).toHaveLength(2);
    expect(removeTransition(diagram, 'x')).toBe(diagram);
  });

  it('clears positions and sets direction and spacing', () => {
    const cleared = clearStatePositions(diagram);
    expect(cleared.states.some((s) => s.position)).toBe(false);
    expect(clearStatePositions(cleared)).toBe(cleared);
    const set = setStateSpacing(setStateDirection(diagram, 'left-right'), 'compact');
    expect(set).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setStateDirection(set, 'left-right')).toBe(set);
    expect(setStateSpacing(diagram, undefined)).toBe(diagram);
  });
});
