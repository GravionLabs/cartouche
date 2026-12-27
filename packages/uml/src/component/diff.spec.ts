import {
  componentDiagramKind,
  diffComponentDiagrams,
  parseComponentDiagram,
  serializeComponentDiagram,
} from '@gravionlabs/cartouche-uml';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from '../testing-arbitraries';
import { diagrams } from './arbitraries';

const diagram = (body: string) =>
  parseComponentDiagram(`kind: component-diagram\nversion: 1\nname: Shop\n${body}`);

const OLD = diagram(`elements:
  - { id: back, type: package, name: Backend }
  - { id: orders, name: Orders, parent: back }
  - { id: cart, name: Cart, position: { x: 0, y: 0 } }
  - { id: api, type: interface, name: Api }
  - { id: gone, type: interface, name: Gone }
relations:
  - { id: a, kind: provides, from: orders, to: api }
  - { id: b, kind: requires, from: cart, to: api }
  - { id: c, kind: requires, from: cart, to: gone }
`);

describe('diffComponentDiagrams', () => {
  it('has no change for the same content in another order', () => {
    const turned = {
      ...OLD,
      elements: [...OLD.elements].reverse(),
      relations: [...OLD.relations].reverse(),
    };

    expect(diffComponentDiagrams(OLD, turned)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('reports elements and relations that were added, removed or changed', () => {
    const now = diagram(`description: New
elements:
  - { id: back, type: package, name: Services }
  - { id: orders, name: Orders, stereotype: service, color: teal, parent: back }
  - { id: cart, name: Cart, position: { x: 0, y: 0 } }
  - { id: api, type: interface, name: Api, description: HTTP }
  - { id: front, type: package, name: Frontend }
relations:
  - { id: a, kind: provides, from: orders, to: api }
  - { id: b, kind: depends-on, from: cart, to: orders, label: calls }
  - { id: d, kind: depends-on, from: front, to: cart }
`);

    expect(componentDiagramKind.diff!(OLD, now).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'description', old: null, new: 'New' }],
      },
      { change: 'removed', element: 'interface', name: 'Gone', id: 'gone' },
      { change: 'added', element: 'package', name: 'Frontend', id: 'front' },
      {
        change: 'changed',
        element: 'package',
        name: 'Services',
        id: 'back',
        fields: [{ field: 'name', old: 'Backend', new: 'Services' }],
      },
      {
        change: 'changed',
        element: 'component',
        name: 'Orders',
        id: 'orders',
        fields: [
          { field: 'stereotype', old: null, new: 'service' },
          { field: 'color', old: null, new: 'teal' },
        ],
      },
      {
        change: 'changed',
        element: 'interface',
        name: 'Api',
        id: 'api',
        fields: [{ field: 'description', old: null, new: 'HTTP' }],
      },
      { change: 'removed', element: 'relation', name: 'Cart → Gone', id: 'c' },
      { change: 'added', element: 'relation', name: 'Frontend → Cart', id: 'd' },
      {
        change: 'changed',
        element: 'relation',
        name: 'Cart → Orders',
        id: 'b',
        fields: [
          { field: 'kind', old: 'requires', new: 'depends-on' },
          { field: 'to', old: 'api', new: 'orders' },
          { field: 'label', old: null, new: 'calls' },
        ],
      },
    ]);
  });

  it.each([
    ['out of', 'orders', undefined, 'back'],
    ['into', 'cart', 'back', undefined],
  ])('reports an element that moved %s a package as one change', (_, id, parent, was) => {
    const now = {
      ...OLD,
      elements: OLD.elements.map((e) => (e.id === id ? { ...e, parent } : e)),
    };

    expect(diffComponentDiagrams(OLD, now).changes).toEqual([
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
      elements: OLD.elements.map((e) =>
        e.id === 'cart' ? { ...e, position: { x: 40, y: 0 } } : e,
      ),
    };

    expect(diffComponentDiagrams(OLD, now)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffComponentDiagrams(OLD, now, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'component',
        name: 'Cart',
        id: 'cart',
        fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 40, y: 0 } }],
      },
    ]);
  });

  it('finds no change between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (d) => {
        expect(
          diffComponentDiagrams(d, parseComponentDiagram(serializeComponentDiagram(d)), {
            positions: true,
          }),
        ).toEqual({ changes: [], positionsChanged: 0 });
      }),
      RUNS,
    );
  });
});
