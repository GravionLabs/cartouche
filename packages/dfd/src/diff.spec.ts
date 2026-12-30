import {
  dataFlowDiagramKind,
  diffDataFlowDiagrams,
  parseDataFlowDiagram,
  serializeDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { diagrams } from './testing-diagrams';

const diagram = (body: string) =>
  parseDataFlowDiagram(`kind: data-flow-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: user, type: external, name: User }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: vault, type: boundary, name: Vault, parent: cloud }
  - { id: web, name: Web, parent: cloud, position: { x: 0, y: 0 } }
  - { id: db, type: store, name: Orders, parent: cloud }
  - { id: gone, name: Gone }
flows:
  - { id: a, from: user, to: web, text: order }
  - { id: b, from: web, to: db }
  - { id: c, from: web, to: gone }
`);

/** The old diagram with one element moved to another parent. */
const reparented = (id: string, parent: string | undefined) => ({
  ...OLD,
  elements: OLD.elements.map((e) => (e.id === id ? { ...e, parent } : e)),
});
/** The changes of flows, each with its fields. */
const flowChanges = (now: typeof OLD) =>
  diffDataFlowDiagrams(OLD, now)
    .changes.filter((change) => change.element === 'flow')
    .map(({ id, fields }) => [id, fields]);

describe('diffDataFlowDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      elements: [...OLD.elements].reverse(),
      flows: [...OLD.flows].reverse(),
    };

    expect(diffDataFlowDiagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports elements and flows that were added, removed or changed', () => {
    const now = diagram(`direction: left-right
elements:
  - { id: user, type: external, name: Customer }
  - { id: cloud, type: boundary, name: Cloud }
  - { id: vault, type: boundary, name: Vault, parent: cloud }
  - { id: web, name: Web, parent: cloud, position: { x: 0, y: 0 } }
  - { id: db, type: store, name: Orders, description: Kept., color: red, parent: cloud }
  - { id: cdn, name: CDN }
flows:
  - { id: a, from: user, to: web, text: order, protocol: HTTPS }
  - { id: b, from: web, to: db }
  - { id: d, from: web, to: cdn }
`);

    expect(dataFlowDiagramKind.diff!(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'direction', old: null, new: 'left-right' }],
      },
      { change: 'removed', element: 'process', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'process', name: 'CDN', id: 'cdn' },
      {
        change: 'changed',
        element: 'external',
        name: 'Customer',
        id: 'user',
        fields: [{ field: 'name', old: 'User', new: 'Customer' }],
      },
      {
        change: 'changed',
        element: 'store',
        name: 'Orders',
        id: 'db',
        fields: [
          { field: 'description', old: null, new: 'Kept.' },
          { field: 'color', old: null, new: 'red' },
        ],
      },
      { change: 'removed', element: 'flow', name: 'Web → Gone', id: 'c' },
      { change: 'added', element: 'flow', name: 'Web → CDN', id: 'd' },
      {
        change: 'changed',
        element: 'flow',
        name: 'Customer → Web',
        id: 'a',
        fields: [{ field: 'protocol', old: null, new: 'HTTPS' }],
      },
    ]);
  });

  it('counts a changed position, and lists it on request', () => {
    const moved = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === 'web' ? { ...e, position: { x: 40, y: 0 } } : e)),
    };

    expect(diffDataFlowDiagrams(OLD, moved)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffDataFlowDiagrams(OLD, moved, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'process',
        name: 'Web',
        id: 'web',
        fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
      },
    ]);
  });

  it('reports the crossings that appear and go when an element moves to another boundary', () => {
    expect(flowChanges(reparented('db', 'vault'))).toEqual([
      ['b', [{ field: 'crosses', old: null, new: ['vault'] }]],
    ]);
    expect(flowChanges(reparented('web', undefined))).toEqual([
      ['a', [{ field: 'crosses', old: ['cloud'], new: null }]],
      ['b', [{ field: 'crosses', old: null, new: ['cloud'] }]],
      ['c', [{ field: 'crosses', old: ['cloud'], new: null }]],
    ]);
  });

  it('reports a crossing that changes because a boundary moved', () => {
    const inside = reparented('db', 'vault');
    const out = {
      ...inside,
      elements: inside.elements.map((e) => (e.id === 'vault' ? { ...e, parent: undefined } : e)),
    };

    expect(diffDataFlowDiagrams(inside, out).changes).toContainEqual(
      expect.objectContaining({
        id: 'b',
        fields: [{ field: 'crosses', old: ['vault'], new: ['cloud', 'vault'] }],
      }),
    );
  });

  it('has no change for any diagram compared with itself', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        const read = parseDataFlowDiagram(serializeDataFlowDiagram(model));
        expect(diffDataFlowDiagrams(model, read, { positions: true })).toEqual({
          changes: [],
          positionsChanged: 0,
        });
      }),
      RUNS,
    );
  });
});
