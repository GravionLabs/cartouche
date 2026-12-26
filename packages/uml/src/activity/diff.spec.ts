import {
  activityDiagramKind,
  diffActivityDiagrams,
  parseActivityDiagram,
  serializeActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const diagram = (body: string) =>
  parseActivityDiagram(`kind: activity-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`lanes:
  - { id: sales, name: Sales }
  - { id: store, name: Store }
  - { id: gone, name: Gone }
nodes:
  - { id: start, type: initial, lane: sales }
  - { id: check, name: Check, lane: sales, position: { x: 0, y: 0 } }
  - { id: pack, name: Pack, lane: sales }
flows:
  - { id: a, from: start, to: check }
  - { id: b, from: check, to: pack, guard: ok }
`);

describe('diffActivityDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = { ...OLD, nodes: [...OLD.nodes].reverse(), flows: [...OLD.flows].reverse() };

    expect(diffActivityDiagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports lanes, nodes and flows that were added, removed or changed', () => {
    const now = diagram(`description: New
lanes:
  - { id: sales, name: Selling }
  - { id: store, name: Store }
  - { id: bank, name: Bank }
nodes:
  - { id: start, type: initial, lane: sales }
  - { id: check, name: Check order, color: "#ff0000", lane: sales, position: { x: 0, y: 0 } }
  - { id: pay, name: Pay, lane: bank }
flows:
  - { id: a, from: start, to: check, guard: now }
  - { id: c, from: check, to: pay }
`);

    expect(diffActivityDiagrams(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'description', old: null, new: 'New' }],
      },
      { change: 'removed', element: 'lane', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'lane', name: 'Bank', id: 'bank' },
      {
        change: 'changed',
        element: 'lane',
        name: 'Selling',
        id: 'sales',
        fields: [{ field: 'name', old: 'Sales', new: 'Selling' }],
      },
      { change: 'removed', element: 'node', name: 'Pack', id: 'pack' },
      { change: 'added', element: 'node', name: 'Pay', id: 'pay' },
      {
        change: 'changed',
        element: 'node',
        name: 'Check order',
        id: 'check',
        fields: [
          { field: 'name', old: 'Check', new: 'Check order' },
          { field: 'color', old: null, new: '#ff0000' },
        ],
      },
      { change: 'removed', element: 'flow', name: 'Check order → Pack', id: 'b' },
      { change: 'added', element: 'flow', name: 'Check order → Pay', id: 'c' },
      {
        change: 'changed',
        element: 'flow',
        name: 'start → Check order',
        id: 'a',
        fields: [{ field: 'guard', old: null, new: 'now' }],
      },
    ]);
  });

  it('reports a node that moved to another lane as one change of its lane', () => {
    const now = {
      ...OLD,
      nodes: OLD.nodes.map((n) => (n.id === 'pack' ? { ...n, lane: 'store' } : n)),
    };

    expect(diffActivityDiagrams(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'node',
        name: 'Pack',
        id: 'pack',
        fields: [{ field: 'lane', old: 'sales', new: 'store' }],
      },
    ]);
  });

  it('reports a lane that moved among the others', () => {
    const [sales, store, gone] = OLD.lanes!;

    expect(diffActivityDiagrams(OLD, { ...OLD, lanes: [store!, gone!, sales!] }).changes).toEqual([
      {
        change: 'changed',
        element: 'lane',
        name: 'Sales',
        id: 'sales',
        fields: [{ field: 'order', old: 'first', new: 'after Gone' }],
      },
    ]);
  });

  it('counts changed positions and lists them on request', () => {
    const now = {
      ...OLD,
      nodes: OLD.nodes.map((n) => (n.id === 'check' ? { ...n, position: { x: 40, y: 0 } } : n)),
    };

    expect(diffActivityDiagrams(OLD, now)).toEqual({ changes: [], positionsChanged: 1 });
    expect(activityDiagramKind.diff!(OLD, now, { positions: true })).toEqual({
      positionsChanged: 1,
      changes: [
        {
          change: 'changed',
          element: 'node',
          name: 'Check',
          id: 'check',
          fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
        },
      ],
    });
  });

  it('finds no change between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (d) => {
        expect(
          diffActivityDiagrams(d, parseActivityDiagram(serializeActivityDiagram(d)), {
            positions: true,
          }),
        ).toEqual({
          changes: [],
          positionsChanged: 0,
        });
      }),
      RUNS,
    );
  });
});
