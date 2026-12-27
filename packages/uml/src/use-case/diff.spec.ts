import {
  diffUseCaseDiagrams,
  parseUseCaseDiagram,
  serializeUseCaseDiagram,
  useCaseDiagramKind,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const diagram = (body: string) =>
  parseUseCaseDiagram(`kind: use-case-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: buyer, type: actor, name: Buyer }
  - { id: shop, type: system, name: Shop }
  - { id: browse, name: Browse, parent: shop }
  - { id: pay, name: Pay, position: { x: 0, y: 0 } }
  - { id: gone, name: Gone }
relations:
  - { id: a, kind: association, from: buyer, to: browse }
  - { id: b, kind: include, from: browse, to: pay }
  - { id: c, kind: association, from: buyer, to: gone }
`);

describe('diffUseCaseDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      elements: [...OLD.elements].reverse(),
      relations: [...OLD.relations].reverse(),
    };

    expect(diffUseCaseDiagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports actors, use cases, systems and relations that were added, removed or changed', () => {
    const now = diagram(`description: New
elements:
  - { id: buyer, type: actor, name: Customer, stereotype: human }
  - { id: shop, type: system, name: Store }
  - { id: browse, name: Browse, parent: shop, description: Look around }
  - { id: pay, name: Pay, position: { x: 0, y: 0 } }
  - { id: clerk, type: actor, name: Clerk }
relations:
  - { id: a, kind: association, from: buyer, to: browse }
  - { id: b, kind: extend, from: browse, to: pay, label: maybe }
  - { id: d, kind: association, from: clerk, to: pay }
`);

    expect(diffUseCaseDiagrams(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'description', old: null, new: 'New' }],
      },
      { change: 'removed', element: 'use case', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'actor', name: 'Clerk', id: 'clerk' },
      {
        change: 'changed',
        element: 'actor',
        name: 'Customer',
        id: 'buyer',
        fields: [
          { field: 'name', old: 'Buyer', new: 'Customer' },
          { field: 'stereotype', old: null, new: 'human' },
        ],
      },
      {
        change: 'changed',
        element: 'system',
        name: 'Store',
        id: 'shop',
        fields: [{ field: 'name', old: 'Shop', new: 'Store' }],
      },
      {
        change: 'changed',
        element: 'use case',
        name: 'Browse',
        id: 'browse',
        fields: [{ field: 'description', old: null, new: 'Look around' }],
      },
      { change: 'removed', element: 'relation', name: 'Customer → Gone', id: 'c' },
      { change: 'added', element: 'relation', name: 'Clerk → Pay', id: 'd' },
      {
        change: 'changed',
        element: 'relation',
        name: 'Browse → Pay',
        id: 'b',
        fields: [
          { field: 'kind', old: 'include', new: 'extend' },
          { field: 'label', old: null, new: 'maybe' },
        ],
      },
    ]);
  });

  it.each([
    ['out of', 'browse', undefined, 'shop'],
    ['into', 'pay', 'shop', undefined],
  ])('reports a use case that moved %s a system as one change of its parent', (_, id, to, was) => {
    const now = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === id ? { ...e, parent: to } : e)),
    };

    expect(diffUseCaseDiagrams(OLD, now).changes).toEqual([
      expect.objectContaining({
        change: 'changed',
        id,
        fields: [{ field: 'parent', old: was ?? null, new: to ?? null }],
      }),
    ]);
  });

  it('counts changed positions and lists them on request', () => {
    const now = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === 'pay' ? { ...e, position: { x: 40, y: 0 } } : e)),
    };

    expect(diffUseCaseDiagrams(OLD, now)).toEqual({ changes: [], positionsChanged: 1 });
    expect(useCaseDiagramKind.diff!(OLD, now, { positions: true })).toEqual({
      positionsChanged: 1,
      changes: [
        {
          change: 'changed',
          element: 'use case',
          name: 'Pay',
          id: 'pay',
          fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
        },
      ],
    });
  });

  it('finds no change between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (d) => {
        expect(
          diffUseCaseDiagrams(d, parseUseCaseDiagram(serializeUseCaseDiagram(d)), {
            positions: true,
          }),
        ).toEqual({ changes: [], positionsChanged: 0 });
      }),
      RUNS,
    );
  });
});
