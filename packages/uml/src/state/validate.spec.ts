import { describe, expect, it } from 'vitest';
import { formatPath } from '@gravionlabs/cartouche-format';
import {
  type State,
  type StateDiagram,
  stateDiagramKind,
  type Transition,
  validateStateDiagram,
} from '@gravionlabs/cartouche-uml';

const state = (id: string, more: Partial<State> = {}): State => ({
  id,
  type: 'state',
  name: id.toUpperCase(),
  ...more,
});
const initial = (id: string, parent?: string): State => ({
  id,
  type: 'initial',
  ...(parent ? { parent } : {}),
});
const final = (id: string): State => ({ id, type: 'final' });
const go = (from: string, to: string, more: Partial<Transition> = {}): Transition => ({
  id: `${from}-${to}`,
  from,
  to,
  ...more,
});

const diagram = (states: State[], transitions: Transition[] = []): StateDiagram => ({
  ...stateDiagramKind.create('A'),
  states,
  transitions,
});

/** What the tests compare: everything but the message. */
const found = (states: State[], transitions: Transition[] = []) =>
  validateStateDiagram(diagram(states, transitions)).map(
    ({ severity, code, elementId, path }) =>
      `${severity} ${code} ${elementId ?? '-'} ${formatPath(path)}`,
  );

const unreached = (states: State[], transitions: Transition[]) =>
  validateStateDiagram(diagram(states, transitions))
    .filter((f) => f.code === 'unreachable-state')
    .map((f) => f.elementId);

describe('validateStateDiagram', () => {
  it('finds nothing in an empty or a complete diagram', () => {
    expect(found([])).toEqual([]);
    expect(
      found([initial('s'), state('a'), final('e')], [go('s', 'a'), go('a', 'e', { trigger: 'x' })]),
    ).toEqual([]);
  });

  const history = (id: string, parent?: string): State => ({
    id,
    type: 'history',
    ...(parent ? { parent } : {}),
  });

  it('finds a history that lies in no state, and a second one of the same state', () => {
    expect(found([initial('s'), history('h')], [go('s', 'h')])).toEqual([
      'error history-outside-state h states[1]',
    ]);
    expect(
      found(
        [initial('s'), state('a'), initial('i', 'a'), history('h', 'a'), history('g', 'a')],
        [go('s', 'h'), go('s', 'g', { trigger: 'x' })],
      ),
    ).toEqual(['error duplicate-history g states[4]']);
  });

  it('warns of a history with more than one way out', () => {
    const states = [initial('s'), state('a'), initial('i', 'a'), history('h', 'a'), state('b')];
    expect(
      found(states, [go('s', 'h'), go('h', 'b'), go('h', 'i2'), go('i', 'b')]).filter((f) =>
        f.includes('history'),
      ),
    ).toEqual(['warning history-ways-out h states[3]']);
    expect(found(states, [go('s', 'h'), go('h', 'b'), go('i', 'b')])).toEqual([]);
  });

  describe('through a history', () => {
    // `b` and `c` are reached by no transition of their own.
    const states = [
      state('a'),
      initial('i', 'a'),
      state('first', { parent: 'a' }),
      state('b', { parent: 'a' }),
      state('deep', { parent: 'b' }),
      initial('bi', 'b'),
      state('c', { parent: 'b' }),
      { id: 'e', type: 'final', parent: 'a' } as State,
      history('h', 'a'),
      state('out'),
    ];
    const inside = [go('i', 'first'), go('bi', 'deep'), go('b', 'out')];

    it('reaches the state, its initial state and every state directly inside', () => {
      const transitions = [go('s', 'h'), ...inside];
      // `c` lies deeper, and a shallow history enters `b` at its initial state.
      expect(unreached([initial('s'), ...states], transitions)).toEqual(['c']);
    });

    it('reaches nothing inside without a way into the history', () => {
      expect(unreached([initial('s'), ...states], [go('s', 'out'), ...inside])).toEqual([
        'a',
        'first',
        'b',
        'deep',
        'c',
        'e',
        'h',
      ]);
    });

    it('counts it too in a diagram without an initial state', () => {
      expect(unreached(states, [go('out', 'h'), go('i', 'first'), go('bi', 'deep')])).toEqual([
        'c',
        'out',
      ]);
    });
  });

  const choice = (id: string): State => ({ id, type: 'choice' });

  it('finds the ways out of a choice without a guard, when there are several', () => {
    const states = [initial('s'), choice('c'), state('a'), state('b')];
    expect(
      found(states, [
        go('s', 'c'),
        go('c', 'a', { guard: 'else' }),
        go('c', 'b', { trigger: 'x', guard: '  ' }),
      ]),
    ).toEqual(['warning unguarded-choice c-b transitions[2]']);
    // The only way out needs none.
    expect(found(states.slice(0, 3), [go('s', 'c'), go('c', 'a')])).toEqual([]);
  });

  it.each<[string, Transition[]]>([
    ['no way in', [go('c', 'a')]],
    ['no way out', [go('a', 'c')]],
    ['no way in and no way out', []],
  ])('finds a choice with %s', (missing, transitions) => {
    const findings = validateStateDiagram(diagram([choice('c'), state('a')], transitions)).filter(
      (f) => f.code === 'incomplete-choice',
    );
    expect(findings.map((f) => [f.severity, f.message, formatPath(f.path)])).toEqual([
      ['warning', `The choice "c" has ${missing}`, 'states[0]'],
    ]);
  });

  const bar = (id: string, type: 'fork' | 'join'): State => ({ id, type });
  const unbalanced = (states: State[], transitions: Transition[]) =>
    validateStateDiagram(diagram(states, transitions))
      .filter((f) => f.code.startsWith('unbalanced-'))
      .map((f) => [f.severity, f.code, f.message, formatPath(f.path)]);
  const around = [state('a'), state('b'), state('c')];

  it('finds nothing wrong with a fork and a join, also not equal ways out of the fork', () => {
    expect(
      found(
        [initial('s'), bar('f', 'fork'), state('a'), state('b'), bar('j', 'join'), final('e')],
        [go('s', 'f'), go('f', 'a'), go('f', 'b'), go('a', 'j'), go('b', 'j'), go('j', 'e')],
      ),
    ).toEqual([]);
  });

  it('finds two equal ways from a fork to the same state', () => {
    expect(
      found(
        [initial('s'), bar('f', 'fork'), state('a')],
        [go('s', 'f'), go('f', 'a'), go('f', 'a', { id: 'again' })],
      ),
    ).toEqual(['warning duplicate-transition again transitions[2]']);
  });

  it.each<[string, Transition[]]>([
    ['more than one way in', [go('a', 'x'), go('b', 'x'), go('x', 'a'), go('x', 'c')]],
    ['fewer than two ways out', [go('a', 'x'), go('x', 'b')]],
    ['more than one way in and fewer than two ways out', [go('a', 'x'), go('b', 'x')]],
  ])('finds a fork with %s', (problem, transitions) => {
    expect(unbalanced([bar('x', 'fork'), ...around], transitions)).toEqual([
      ['warning', 'unbalanced-fork', `The fork "x" has ${problem}`, 'states[0]'],
    ]);
  });

  it.each<[string, Transition[]]>([
    ['fewer than two ways in', [go('a', 'x'), go('x', 'b')]],
    ['more than one way out', [go('a', 'x'), go('b', 'x'), go('x', 'a'), go('x', 'c')]],
    ['fewer than two ways in and more than one way out', [go('x', 'a'), go('x', 'b')]],
  ])('finds a join with %s', (problem, transitions) => {
    expect(unbalanced([bar('x', 'join'), ...around], transitions)).toEqual([
      ['warning', 'unbalanced-join', `The join "x" has ${problem}`, 'states[0]'],
    ]);
  });

  it('finds a state that lies in a choice', () => {
    expect(
      found([initial('s'), choice('c'), state('a', { parent: 'c' })], [go('s', 'c'), go('c', 'a')]),
    ).toContain('error pseudostate-parent a states[2].parent');
  });

  it('is what the kind reports', () => {
    const wrong = diagram([state('a')]);
    expect(stateDiagramKind.validate(wrong)).toEqual(validateStateDiagram(wrong));
  });

  it('finds transitions from and to unknown states', () => {
    expect(found([initial('s')], [go('s', 'x'), go('y', 's')])).toEqual([
      'error unknown-state s-x transitions[0].to',
      'error unknown-state y-s transitions[1].from',
      'error transition-into-initial y-s transitions[1].to',
    ]);
  });

  it('finds transitions out of a final state', () => {
    expect(
      found([initial('s'), final('e'), state('a')], [go('s', 'e'), go('e', 'a', { trigger: 't' })]),
    ).toEqual(['error transition-out-of-final e-a transitions[1].from']);
  });

  it('finds an unknown parent and a pseudostate as parent', () => {
    expect(
      found(
        [initial('s'), state('a', { parent: 'x' }), final('e'), state('b', { parent: 'e' })],
        [go('s', 'a'), go('a', 'e'), go('a', 'b', { trigger: 't' })],
      ),
    ).toEqual([
      'error unknown-parent a states[1].parent',
      'error pseudostate-parent b states[3].parent',
    ]);
  });

  it('finds each circle of parents once, at its first state', () => {
    const findings = validateStateDiagram(
      diagram([
        state('in', { parent: 'b' }),
        state('a', { parent: 'b' }),
        state('b', { parent: 'a' }),
        state('c', { parent: 'c' }),
      ]),
    ).filter((f) => f.code === 'parent-cycle');
    expect(findings.map((f) => f.elementId)).toEqual(['a', 'c']);
    expect(findings[0]!.message).toContain('A → B → A');
  });

  it('finds a second initial state of the same parent', () => {
    expect(found([initial('s'), initial('t'), state('a')], [go('s', 'a')])).toEqual([
      'error duplicate-initial-state t states[1]',
    ]);
  });

  it('warns of states without an initial state', () => {
    expect(found([state('a'), state('b', { parent: 'a' })], [go('b', 'a')])).toEqual([
      'warning unreachable-state b states[1]',
      'warning missing-initial-state a states[0]',
      'warning missing-initial-state - states',
    ]);
  });

  it('warns of equal names with the same parent only', () => {
    expect(
      found(
        [
          initial('s'),
          state('a'),
          state('b', { name: 'A' }),
          state('c', { name: 'A', parent: 'a' }),
        ],
        [go('s', 'a'), go('a', 'b'), go('b', 'c')],
      ).filter((line) => line.includes('duplicate')),
    ).toEqual(['warning duplicate-state-name b states[2].name']);
  });

  it('warns of two transitions with the same trigger and guard from one state', () => {
    const states = [initial('s'), state('a'), state('b')];
    expect(
      found(states, [
        go('s', 'a'),
        go('a', 'b', { trigger: 't', guard: 'g' }),
        go('a', 'a', { trigger: 't', guard: 'h' }),
        go('a', 'a', { id: 'again', trigger: 't', guard: 'g' }),
      ]),
    ).toEqual(['warning duplicate-transition again transitions[3]']);
  });

  describe('reached states', () => {
    it('warns of a state that only unreached states lead to', () => {
      expect(
        unreached(
          [initial('s'), state('a'), state('b'), state('c')],
          [go('s', 'a'), go('b', 'c'), go('c', 'b')],
        ),
      ).toEqual(['b', 'c']);
    });

    it('enters a parent at its initial state', () => {
      const states = [
        initial('s'),
        state('p'),
        initial('i', 'p'),
        state('a', { parent: 'p' }),
        state('b', { parent: 'p' }),
      ];
      expect(unreached(states, [go('s', 'p'), go('i', 'a')])).toEqual(['b']);
      // Entered directly, the parent is not entered at its initial state.
      expect(unreached(states, [go('s', 'b'), go('i', 'a')])).toEqual(['a']);
    });

    it('takes the transitions of a parent for the states in it', () => {
      expect(
        unreached(
          [initial('s'), state('p'), state('a', { parent: 'p' }), state('b')],
          [go('s', 'a'), go('p', 'b')],
        ),
      ).toEqual([]);
    });

    it('takes any target as entered without an initial state of the diagram', () => {
      expect(unreached([state('a'), state('b')], [go('a', 'b'), go('a', 'a')])).toEqual(['a']);
    });

    it('ends for a circle of parents', () => {
      expect(
        unreached(
          [initial('s'), state('a', { parent: 'b' }), state('b', { parent: 'a' })],
          [go('s', 'a')],
        ),
      ).toEqual([]);
    });
  });
});
