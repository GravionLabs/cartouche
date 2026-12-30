import {
  diffErDiagrams,
  type Entity,
  type ErDiagram,
  erDiagramKind,
} from '@gravionlabs/cartouche-er';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RUNS } from './testing-arbitraries';
import { diagrams } from './testing-diagrams';

/** The same diagram in other objects, as two files give it. */
const copyOf = (model: ErDiagram) => erDiagramKind.parse(erDiagramKind.serialize(model)).model;

const order: Entity = {
  id: 'order',
  name: 'Order',
  attributes: [
    { name: 'id', type: 'uuid', key: true },
    { name: 'total', type: 'integer' },
  ],
  position: { x: 0, y: 0 },
};
const customer: Entity = { id: 'customer', name: 'Customer', attributes: [] };
const base: ErDiagram = {
  ...erDiagramKind.create('Shop'),
  entities: [order, customer],
  relationships: [
    { id: 'places', from: 'customer', to: 'order', cardinality: { from: 'one', to: 'many' } },
  ],
};
const places = base.relationships[0]!;

describe('diffErDiagrams', () => {
  it('finds nothing between a diagram and itself', () => {
    fc.assert(
      fc.property(diagrams, (model) => {
        expect(diffErDiagrams(model, copyOf(model), { positions: true })).toEqual({
          changes: [],
          positionsChanged: 0,
        });
      }),
      RUNS,
    );
  });

  it('finds nothing when only the order of lists and attributes differs, or a flag is `false`', () => {
    const other: ErDiagram = {
      ...base,
      entities: [
        customer,
        { ...order, attributes: [{ ...order.attributes[1]!, key: false }, order.attributes[0]!] },
      ],
      relationships: [{ ...places, identifying: false }],
    };

    expect(diffErDiagrams(base, other)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('lists added and removed entities and relationships by their names', () => {
    const other: ErDiagram = {
      ...base,
      entities: [order, { id: 'invoice', name: 'Invoice', attributes: [] }],
      relationships: [{ ...places, id: 'bills', from: 'invoice', label: 'bills' }],
    };

    expect(diffErDiagrams(base, other).changes).toEqual([
      { change: 'removed', element: 'entity', name: 'Customer', id: 'customer' },
      { change: 'added', element: 'entity', name: 'Invoice', id: 'invoice' },
      { change: 'removed', element: 'relationship', name: 'Customer → Order', id: 'places' },
      { change: 'added', element: 'relationship', name: 'bills', id: 'bills' },
    ]);
  });

  it('names the changed fields of the diagram, entities and relationships', () => {
    const other: ErDiagram = {
      ...base,
      description: 'Orders',
      entities: [{ ...order, name: 'Purchase', color: 'blue' }, customer],
      relationships: [
        { ...places, identifying: true, cardinality: { from: 'zero-or-one', to: 'many' } },
      ],
    };

    expect(diffErDiagrams(base, other).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'description', old: null, new: 'Orders' }],
      },
      {
        change: 'changed',
        element: 'entity',
        name: 'Purchase',
        id: 'order',
        fields: [
          { field: 'name', old: 'Order', new: 'Purchase' },
          { field: 'color', old: null, new: 'blue' },
        ],
      },
      {
        change: 'changed',
        element: 'relationship',
        name: 'Customer → Purchase',
        id: 'places',
        fields: [
          { field: 'identifying', old: false, new: true },
          { field: 'cardinality.from', old: 'one', new: 'zero-or-one' },
        ],
      },
    ]);
  });

  it('matches attributes by their name and reports them with the id of the entity', () => {
    const other: ErDiagram = {
      ...base,
      entities: [
        {
          ...order,
          attributes: [
            { name: 'total', type: 'money', optional: true },
            { name: 'note', type: '' },
          ],
        },
        customer,
      ],
    };

    expect(diffErDiagrams(base, other).changes).toEqual([
      { change: 'removed', element: 'attribute', name: 'Order.id', id: 'order' },
      { change: 'added', element: 'attribute', name: 'Order.note', id: 'order' },
      {
        change: 'changed',
        element: 'attribute',
        name: 'Order.total',
        id: 'order',
        fields: [
          { field: 'type', old: 'integer', new: 'money' },
          { field: 'optional', old: false, new: true },
        ],
      },
    ]);
  });

  it('counts changed bends as a changed position, not as changed content', () => {
    const bent: ErDiagram = {
      ...base,
      relationships: [{ ...places, bends: [{ x: 1, y: 2 }] }],
    };

    expect(diffErDiagrams(base, bent)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffErDiagrams(base, bent, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'relationship',
        name: 'Customer → Order',
        id: 'places',
        fields: [{ field: 'bends', old: null, new: [{ x: 1, y: 2 }] }],
      },
    ]);
  });

  it('counts positions, and lists them only on request', () => {
    const other: ErDiagram = {
      ...base,
      entities: [{ ...order, position: { x: 5, y: 0 } }, customer],
    };

    expect(erDiagramKind.diff!(base, other)).toEqual({ changes: [], positionsChanged: 1 });
    expect(erDiagramKind.diff!(base, other, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'entity',
        name: 'Order',
        id: 'order',
        fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 5, y: 0 } }],
      },
    ]);
  });
});
