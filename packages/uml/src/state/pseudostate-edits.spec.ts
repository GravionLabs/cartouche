import { describe, expect, it } from 'vitest';
import { copyStateElements, pasteStateElements } from './clipboard';
import {
  addState,
  allowedStateParents,
  allowedStateTypes,
  changeState,
  mayHoldHistory,
  removeState,
  setStateParent,
} from './edits';
import type { StateDiagram } from './model';

const diagram: StateDiagram = {
  kind: 'state-diagram',
  version: 1,
  name: 'Player',
  states: [
    { id: 'start', type: 'initial' },
    { id: 'on', type: 'state', name: 'On' },
    { id: 'recall', type: 'history', parent: 'on' },
    { id: 'playing', type: 'state', name: 'Playing', parent: 'on' },
    { id: 'off', type: 'state', name: 'Off' },
    { id: 'pick', type: 'choice' },
    { id: 'end', type: 'final' },
  ],
  transitions: [
    { id: 'go', from: 'start', to: 'pick' },
    { id: 'back', from: 'pick', to: 'recall', guard: 'resume' },
    { id: 'quit', from: 'pick', to: 'end', guard: 'else' },
  ],
};
const get = (of: StateDiagram, id: string) => of.states.find((s) => s.id === id);

describe('a history', () => {
  it('is added into a state that has none, and into nothing else', () => {
    expect(addState(diagram, { type: 'history', parent: 'off' }).states.at(-1)).toEqual({
      id: 'history',
      type: 'history',
      parent: 'off',
    });
    for (const parent of [undefined, 'on', 'pick', 'nowhere']) {
      const fields = parent === undefined ? {} : { parent };
      expect(addState(diagram, { type: 'history', ...fields })).toBe(diagram);
      expect(mayHoldHistory(diagram, parent)).toBe(false);
    }
  });

  it('stays in a state, and goes into none that has one', () => {
    expect(setStateParent(diagram, 'recall', undefined)).toBe(diagram);
    expect(get(setStateParent(diagram, 'recall', 'off'), 'recall')!.parent).toBe('off');
    const two = addState(diagram, { type: 'history', parent: 'off' });
    expect(setStateParent(two, 'history', 'on')).toBe(two);
    expect(allowedStateParents(two, 'history').map(({ id }) => id)).toEqual(['playing', 'off']);
  });
});

describe('the type of a pseudostate', () => {
  it('can be another one that its ways and its place allow', () => {
    // A way leads into it and two out of it: no start, no end, and no history outside of a state.
    expect(allowedStateTypes(diagram, 'pick')).toEqual(['choice', 'fork', 'join']);
    // The diagram has a start already.
    expect(allowedStateTypes(diagram, 'end')).toEqual(['final', 'choice', 'fork', 'join']);
    expect(allowedStateTypes(diagram, 'recall')).toContain('history');
    expect(allowedStateTypes(diagram, 'on')).toEqual(['state']);
    expect(allowedStateTypes(diagram, 'nowhere')).toEqual([]);
  });

  it('changes only to one of these', () => {
    expect(get(changeState(diagram, 'pick', { type: 'fork' }), 'pick')!.type).toBe('fork');
    for (const type of ['initial', 'final', 'history'] as const) {
      expect(changeState(diagram, 'pick', { type })).toBe(diagram);
    }
  });
});

describe('a copied history', () => {
  const paste = (to: StateDiagram, ids: readonly string[]) =>
    pasteStateElements(to, copyStateElements(diagram, ids)!);

  it('goes along with its state', () => {
    const { diagram: next, ids } = paste(diagram, ['on']);
    const added = next.states.filter((s) => ids.includes(s.id));
    expect(added.map(({ type }) => type)).toEqual(['state', 'history', 'state']);
    expect(added[1]!.parent).toBe(added[0]!.id);
  });

  it('alone goes back into its state after it was cut', () => {
    const { diagram: next, ids } = paste(removeState(diagram, 'recall'), ['recall']);
    expect(ids).toHaveLength(1);
    expect(get(next, ids[0]!)).toMatchObject({ type: 'history', parent: 'on' });
  });

  it('alone is left out where its state has one already or is gone', () => {
    for (const to of [diagram, removeState(diagram, 'on')]) {
      const { diagram: next, ids, idOf, added } = paste(to, ['recall']);
      expect(ids).toEqual([]);
      expect(idOf.size).toBe(0);
      expect(added.states).toEqual([]);
      expect(next.states).toHaveLength(to.states.length);
    }
  });

  it('is taken from a text that gives it no place', () => {
    const copy = copyStateElements(diagram, ['recall'])!;
    const bare = {
      ...copy,
      states: copy.states.map(({ id, type, parent }) => ({ id, type, parent: parent! })),
    };
    const { diagram: next, ids } = pasteStateElements(removeState(diagram, 'recall'), bare);
    expect(get(next, ids[0]!)).toMatchObject({ type: 'history', parent: 'on' });
  });

  it('is left out with its ways while the other copies stay', () => {
    const { diagram: next, ids, idOf, added } = paste(diagram, ['recall', 'pick']);
    expect([...idOf]).toEqual([['pick', ids[0]]]);
    expect(added.states.map(({ type }) => type)).toEqual(['choice']);
    expect(next.states.filter((s) => s.type === 'history')).toHaveLength(1);
    expect(next.states.filter((s) => ids.includes(s.id)).map(({ type }) => type)).toEqual([
      'choice',
    ]);
    expect(next.transitions).toHaveLength(diagram.transitions.length);
  });
});
