import {
  c4DiagramKind,
  diffC4Diagrams,
  parseC4Diagram,
  serializeC4Diagram,
} from '@gravionlabs/cartouche-c4';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '@gravionlabs/cartouche-format/testing/arbitraries';
import { diagrams } from './testing-diagrams';

const diagram = (body: string) =>
  parseC4Diagram(`kind: c4-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: customer, type: person, name: Customer }
  - { id: shop, type: boundary, name: Shop }
  - { id: db, type: container, name: Database, parent: shop }
  - { id: web, type: container, name: Web app, position: { x: 0, y: 0 } }
  - { id: gone, name: Gone }
relations:
  - { id: a, from: customer, to: web, text: Orders }
  - { id: b, from: web, to: db }
  - { id: c, from: web, to: gone }
`);

describe('diffC4Diagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      elements: [...OLD.elements].reverse(),
      relations: [...OLD.relations].reverse(),
    };

    expect(diffC4Diagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports elements and relations that were added, removed or changed', () => {
    const now = diagram(`direction: left-right
elements:
  - { id: customer, type: person, name: Customer, external: true }
  - { id: shop, type: boundary, name: Shop }
  - { id: db, type: container, name: Database, technology: PostgreSQL, shape: database }
  - { id: web, type: container, name: Web app, position: { x: 0, y: 0 } }
  - { id: cdn, name: CDN }
relations:
  - { id: a, from: customer, to: web, text: Orders, technology: HTTPS }
  - { id: b, from: web, to: db }
  - { id: d, from: web, to: cdn }
`);

    expect(c4DiagramKind.diff!(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'direction', old: null, new: 'left-right' }],
      },
      { change: 'removed', element: 'system', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'system', name: 'CDN', id: 'cdn' },
      {
        change: 'changed',
        element: 'person',
        name: 'Customer',
        id: 'customer',
        fields: [{ field: 'external', old: null, new: true }],
      },
      {
        change: 'changed',
        element: 'container',
        name: 'Database',
        id: 'db',
        fields: [
          { field: 'technology', old: null, new: 'PostgreSQL' },
          { field: 'shape', old: null, new: 'database' },
          { field: 'parent', old: 'shop', new: null },
        ],
      },
      { change: 'removed', element: 'relation', name: 'Web app → Gone', id: 'c' },
      { change: 'added', element: 'relation', name: 'Web app → CDN', id: 'd' },
      {
        change: 'changed',
        element: 'relation',
        name: 'Customer → Web app',
        id: 'a',
        fields: [{ field: 'technology', old: null, new: 'HTTPS' }],
      },
    ]);
  });

  it('counts a changed position, and lists it on request', () => {
    const moved = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === 'web' ? { ...e, position: { x: 40, y: 0 } } : e)),
    };

    expect(diffC4Diagrams(OLD, moved)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffC4Diagrams(OLD, moved, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'container',
        name: 'Web app',
        id: 'web',
        fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
      },
    ]);
  });

  it('has no change for any diagram compared with itself', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        const read = parseC4Diagram(serializeC4Diagram(model));
        expect(diffC4Diagrams(model, read, { positions: true })).toEqual({
          changes: [],
          positionsChanged: 0,
        });
      }),
      RUNS,
    );
  });
});
