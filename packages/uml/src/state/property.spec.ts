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
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';
import { FIELDS } from './fields';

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
