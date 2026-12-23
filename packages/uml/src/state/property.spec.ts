import { DIRECTIONS, NODE_COLORS, type NodeColor, SPACINGS } from '@gravionlabs/cartouche-format';
import {
  STATE_DIAGRAM_KIND,
  STATE_DIAGRAM_VERSION,
  STATE_TYPES,
  type State,
  type StateDiagram,
  addState,
  addTransition,
  changeState,
  changeTransition,
  moveState,
  parseStateDiagram,
  removeState,
  setStateParent,
  validateStateDiagram,
  serializeStateDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  itRefusesBadInput,
  itRoundTrips,
  nonEmpty,
  record,
  reference,
  RUNS,
  uniquely,
} from '../testing-arbitraries';
import { FIELDS } from './fields';

const color: fc.Arbitrary<NodeColor> = fc.oneof(
  fc.constantFrom(...NODE_COLORS),
  fc.stringMatching(/^#[0-9a-fA-F]{6}$/).map((value) => value as NodeColor),
);
const coordinate = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.maxSafeInteger());
const point = record({ x: coordinate, y: coordinate }, ['x', 'y']);

const stateValue = record(
  {
    id: nonEmpty,
    type: fc.constantFrom(...STATE_TYPES),
    name: nonEmpty,
    description: nonEmpty,
    color,
    position: point,
    entry: nonEmpty,
    do: nonEmpty,
    exit: nonEmpty,
  },
  ['id', 'type', 'name'],
);

/** States with unique ids, some of them in others; those that others lie in without position. */
const states: fc.Arbitrary<State[]> = fc.array(stateValue, { maxLength: 4 }).chain((generated) => {
  const id = uniquely();
  const named = generated.map((state): State => ({ ...state, id: id(state.id) }));
  const ids = named.map((state) => state.id);
  return fc
    .tuple(...named.map(() => fc.option(reference(ids), { nil: undefined })))
    .map((parents) => {
      const holding = new Set(parents);
      return named.map((state, i): State => {
        const { position, name, ...rest } = state;
        const parent = parents[i];
        return {
          ...rest,
          // Only a state needs a name.
          ...(state.type === 'state' || i % 2 === 0 ? { name: name! } : {}),
          ...(position && !holding.has(state.id) ? { position } : {}),
          ...(parent === undefined ? {} : { parent }),
        };
      });
    });
});

/** Any state diagram in the normal form of the reader. */
const diagrams: fc.Arbitrary<StateDiagram> = states.chain((generated) => {
  const ids = generated.map((state) => state.id);
  const transition = record(
    {
      id: nonEmpty,
      from: reference(ids),
      to: reference(ids),
      trigger: nonEmpty,
      guard: nonEmpty,
      action: nonEmpty,
    },
    ['id', 'from', 'to'],
  );
  return fc.array(transition, { maxLength: 3 }).chain((transitions) => {
    const next = uniquely();
    ids.forEach(next);
    return record(
      {
        kind: fc.constant(STATE_DIAGRAM_KIND),
        version: fc.constant(STATE_DIAGRAM_VERSION),
        name: nonEmpty,
        description: nonEmpty,
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        states: fc.constant(generated),
        transitions: fc.constant(transitions.map((t) => ({ ...t, id: next(t.id) }))),
      },
      ['kind', 'version', 'name', 'states', 'transitions'],
    );
  });
});

describe('state diagram file, property-based', () => {
  itRoundTrips(diagrams, parseStateDiagram, serializeStateDiagram);
  itRefusesBadInput(
    diagrams,
    parseStateDiagram,
    serializeStateDiagram,
    { kind: STATE_DIAGRAM_KIND, version: STATE_DIAGRAM_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

/** An edit with ids of the diagram, or ones it does not have. */
const edit = fc.record({
  kind: fc.constantFrom('add', 'change', 'move', 'parent', 'remove', 'connect', 'reconnect'),
  a: fc.nat(8),
  b: fc.nat(8),
  type: fc.constantFrom(...STATE_TYPES),
  name: fc.option(nonEmpty, { nil: undefined }),
});

function apply(
  d: StateDiagram,
  { kind, a, b, type, name }: typeof edit extends fc.Arbitrary<infer E> ? E : never,
): StateDiagram {
  const first = d.states[a]?.id ?? 'unknown';
  const second = d.states[b]?.id;
  switch (kind) {
    case 'add':
      return addState(d, {
        type,
        ...(name ? { name } : {}),
        ...(second ? { parent: second } : {}),
      });
    case 'change':
      return changeState(d, first, { type, name });
    case 'move':
      return moveState(d, first, { x: a - 4, y: b }, new Map([[first, { x: 1, y: 2 }]]));
    case 'parent':
      return setStateParent(d, first, second);
    case 'remove':
      return removeState(d, first);
    case 'connect':
      return addTransition(d, { from: first, to: second ?? 'unknown' });
    case 'reconnect':
      return changeTransition(d, d.transitions[a]?.id ?? 'unknown', { to: second });
  }
  return d;
}

const circles = (d: StateDiagram) =>
  validateStateDiagram(d).filter((f) => f.code === 'parent-cycle').length;

describe('state diagram edits, property-based', () => {
  it('make nothing the reader refuses, and no circle of parents', () => {
    fc.assert(
      fc.property(diagrams, fc.array(edit, { maxLength: 6 }), (diagram, edits) => {
        let current = diagram;
        for (const next of edits) {
          const result = apply(current, next);
          expect(parseStateDiagram(serializeStateDiagram(result))).toStrictEqual(result);
          expect(circles(result)).toBeLessThanOrEqual(circles(current));
          current = result;
        }
      }),
      RUNS,
    );
  });
});
