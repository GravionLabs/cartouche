import {
  diffStateDiagrams,
  parseStateDiagram,
  serializeStateDiagram,
  stateDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const diagram = (body: string) =>
  parseStateDiagram(`kind: state-diagram\nversion: 1\nname: Order\n${body}`);

const OLD = diagram(`states:
  - { id: start, type: initial }
  - { id: open, name: Open }
  - { id: paid, name: Paid, parent: open }
  - { id: sent, name: Sent, position: { x: 0, y: 0 } }
  - { id: gone, name: Gone }
transitions:
  - { id: a, from: start, to: open }
  - { id: b, from: paid, to: sent, trigger: ship }
  - { id: c, from: sent, to: gone }
`);

describe('diffStateDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      states: [...OLD.states].reverse(),
      transitions: [...OLD.transitions].reverse(),
    };

    expect(diffStateDiagrams(OLD, turned)).toEqual({
      changes: [],
      positionsChanged: 0,
    });
  });

  it('reports states and transitions that were added, removed or changed', () => {
    const now = diagram(`description: New
states:
  - { id: start, type: initial }
  - { id: open, name: Opened, entry: log }
  - { id: paid, name: Paid, parent: open }
  - { id: sent, name: Sent, position: { x: 0, y: 0 } }
  - { id: done, type: final }
transitions:
  - { id: a, from: start, to: open }
  - { id: b, from: paid, to: sent, trigger: ship, guard: ok, action: mail }
  - { id: d, from: sent, to: done }
`);

    expect(diffStateDiagrams(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Order',
        fields: [{ field: 'description', old: null, new: 'New' }],
      },
      { change: 'removed', element: 'state', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'state', name: 'done', id: 'done' },
      {
        change: 'changed',
        element: 'state',
        name: 'Opened',
        id: 'open',
        fields: [
          { field: 'name', old: 'Open', new: 'Opened' },
          { field: 'entry', old: null, new: 'log' },
        ],
      },
      {
        change: 'removed',
        element: 'transition',
        name: 'Sent → Gone',
        id: 'c',
      },
      { change: 'added', element: 'transition', name: 'Sent → done', id: 'd' },
      {
        change: 'changed',
        element: 'transition',
        name: 'Paid → Sent',
        id: 'b',
        fields: [
          { field: 'guard', old: null, new: 'ok' },
          { field: 'action', old: null, new: 'mail' },
        ],
      },
    ]);
  });

  it.each([
    ['out of', 'paid', undefined, 'open'],
    ['into', 'sent', 'open', undefined],
  ])('reports a state that moved %s another as one change of its parent', (_, id, parent, was) => {
    const now = {
      ...OLD,
      states: OLD.states.map((s) => (s.id === id ? { ...s, parent } : s)),
    };

    expect(diffStateDiagrams(OLD, now).changes).toEqual([
      expect.objectContaining({
        change: 'changed',
        id,
        fields: [{ field: 'parent', old: was ?? null, new: parent ?? null }],
      }),
    ]);
  });

  it('counts changed positions and lists them on request', () => {
    const now = {
      ...OLD,
      states: OLD.states.map((s) => (s.id === 'sent' ? { ...s, position: { x: 40, y: 0 } } : s)),
    };

    expect(diffStateDiagrams(OLD, now)).toEqual({
      changes: [],
      positionsChanged: 1,
    });
    expect(stateDiagramKind.diff!(OLD, now, { positions: true })).toEqual({
      positionsChanged: 1,
      changes: [
        {
          change: 'changed',
          element: 'state',
          name: 'Sent',
          id: 'sent',
          fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
        },
      ],
    });
  });

  it('finds no change between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (d) => {
        expect(
          diffStateDiagrams(d, parseStateDiagram(serializeStateDiagram(d)), {
            positions: true,
          }),
        ).toEqual({ changes: [], positionsChanged: 0 });
      }),
      RUNS,
    );
  });
});
