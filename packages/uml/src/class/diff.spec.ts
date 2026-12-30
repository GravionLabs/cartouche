import { describe, expect, it } from 'vitest';
import { diffClassDiagrams } from './diff';
import { classDiagramKind } from './kind';
import type { Class, ClassDiagram } from './model';
import { parseClassDiagram } from './parse';

const order: Class = {
  id: 'order',
  name: 'Order',
  attributes: [{ visibility: '-', name: 'total', type: 'number' }],
  methods: [
    { visibility: '+', name: 'add', params: 'line: Line', returns: 'void' },
    { visibility: '+', name: 'add', params: 'id: string', returns: 'void' },
  ],
  position: { x: 0, y: 0 },
};
const customer: Class = { id: 'customer', name: 'Customer', attributes: [], methods: [] };
const base: ClassDiagram = {
  ...classDiagramKind.create('Shop'),
  packages: [{ id: 'domain', name: 'Domain' }],
  classes: [order, customer],
  relations: [{ id: 'places', kind: 'association', from: 'customer', to: 'order' }],
};

describe('diffClassDiagrams', () => {
  it('finds nothing between equal diagrams, whatever the order of their lists and members', () => {
    const other: ClassDiagram = {
      ...base,
      classes: [customer, { ...order, methods: [...order.methods].reverse() }],
    };

    expect(diffClassDiagrams(base, other)).toEqual({ changes: [], positionsChanged: 0 });
  });

  it('lists added and removed packages, classes and relations by their names', () => {
    const other: ClassDiagram = {
      ...base,
      packages: [{ id: 'app', name: 'Application' }],
      classes: [order],
      relations: [{ id: 'self', kind: 'association', from: 'order', to: 'order', label: 'next' }],
    };

    expect(diffClassDiagrams(base, other).changes).toEqual([
      { change: 'removed', element: 'package', name: 'Domain', id: 'domain' },
      { change: 'added', element: 'package', name: 'Application', id: 'app' },
      { change: 'removed', element: 'class', name: 'Customer', id: 'customer' },
      { change: 'removed', element: 'relation', name: 'Customer → Order', id: 'places' },
      { change: 'added', element: 'relation', name: 'next', id: 'self' },
    ]);
  });

  it('names the changed fields, old and new, matching by id', () => {
    const other: ClassDiagram = {
      ...base,
      direction: 'left-to-right' as ClassDiagram['direction'],
      classes: [{ ...order, name: 'Purchase', abstract: true }, customer],
      relations: [{ ...base.relations[0]!, kind: 'dependency', multiplicity: { to: '1' } }],
    };

    expect(diffClassDiagrams(base, other).changes).toEqual([
      {
        change: 'changed',
        element: 'diagram',
        name: 'Shop',
        fields: [{ field: 'direction', old: null, new: 'left-to-right' }],
      },
      {
        change: 'changed',
        element: 'class',
        name: 'Purchase',
        id: 'order',
        fields: [
          { field: 'name', old: 'Order', new: 'Purchase' },
          { field: 'abstract', old: false, new: true },
        ],
      },
      {
        change: 'changed',
        element: 'relation',
        name: 'Customer → Purchase',
        id: 'places',
        fields: [
          { field: 'kind', old: 'association', new: 'dependency' },
          { field: 'multiplicity.to', old: null, new: '1' },
        ],
      },
    ]);
  });

  it('compares members by name, and overloads by their parameters', () => {
    const other: ClassDiagram = {
      ...base,
      classes: [
        {
          ...order,
          attributes: [
            { visibility: '-', name: 'total', type: 'Money' },
            { visibility: '+', name: 'id', type: 'string' },
          ],
          methods: [{ ...order.methods[1]!, returns: 'boolean' }],
        },
        customer,
      ],
    };

    expect(diffClassDiagrams(base, other).changes).toEqual([
      { change: 'added', element: 'attribute', name: 'Order.id', id: 'order' },
      {
        change: 'changed',
        element: 'attribute',
        name: 'Order.total',
        id: 'order',
        fields: [{ field: 'type', old: 'number', new: 'Money' }],
      },
      { change: 'removed', element: 'method', name: 'Order.+add(line: Line): void', id: 'order' },
      {
        change: 'changed',
        element: 'method',
        name: 'Order.add',
        id: 'order',
        fields: [{ field: 'returns', old: 'void', new: 'boolean' }],
      },
    ]);
  });

  it('counts positions and sizes, and lists them only on request', () => {
    const other: ClassDiagram = {
      ...base,
      packages: [{ ...base.packages[0]!, size: { width: 10, height: 10 } }],
      classes: [{ ...order, position: { x: 5, y: 0 } }, customer],
    };

    expect(diffClassDiagrams(base, other)).toEqual({ changes: [], positionsChanged: 2 });
    expect(diffClassDiagrams(base, other, { positions: true }).changes[1]).toEqual({
      change: 'changed',
      element: 'class',
      name: 'Order',
      id: 'order',
      fields: [{ field: 'position', old: { x: 0, y: 0 }, new: { x: 5, y: 0 } }],
    });
  });
});

describe('navigable', () => {
  const navigable: ClassDiagram = {
    ...base,
    relations: [{ ...base.relations[0]!, navigable: 'to' }],
  };

  it('is a changed field of the relation', () => {
    expect(diffClassDiagrams(base, navigable).changes).toEqual([
      {
        change: 'changed',
        element: 'relation',
        name: 'Customer → Order',
        id: 'places',
        fields: [{ field: 'navigable', old: null, new: 'to' }],
      },
    ]);
  });
});

describe('the diff of static and abstract members', () => {
  const after: ClassDiagram = {
    ...base,
    classes: [
      {
        ...order,
        attributes: [{ ...order.attributes[0]!, static: true }],
        methods: [{ ...order.methods[0]!, abstract: true }, order.methods[1]!],
      },
      customer,
    ],
  };

  it('lists a changed mark as a changed field of the member', () => {
    expect(diffClassDiagrams(base, after).changes).toEqual([
      {
        change: 'changed',
        element: 'attribute',
        name: 'Order.total',
        id: 'order',
        fields: [{ field: 'static', old: false, new: true }],
      },
      {
        change: 'changed',
        element: 'method',
        name: 'Order.add',
        id: 'order',
        fields: [{ field: 'abstract', old: false, new: true }],
      },
    ]);
    expect(diffClassDiagrams(after, base).changes.map((c) => c.change)).toEqual([
      'changed',
      'changed',
    ]);
  });

  it('names an added method with its words', () => {
    const added: ClassDiagram = {
      ...base,
      classes: [
        {
          ...order,
          methods: [
            ...order.methods,
            { visibility: '+', static: true, name: 'create', params: '', returns: 'Order' },
          ],
        },
        customer,
      ],
    };
    expect(diffClassDiagrams(base, added).changes).toMatchObject([
      { change: 'added', name: 'Order.+static create(): Order' },
    ]);
  });
});

describe('the comparison of bends', () => {
  const bent = (bends: string) =>
    parseClassDiagram(`kind: class-diagram
version: 1
name: Bent
classes:
  - { id: a, name: A }
  - { id: b, name: B }
relations:
  - { id: r, kind: association, from: a, to: b${bends} }
`);

  it('counts changed bends as a changed position, not as changed content', () => {
    const before = bent('');
    const after = bent(', bends: [{ x: 1, y: 2 }]');

    expect(diffClassDiagrams(before, after)).toEqual({ changes: [], positionsChanged: 1 });
    expect(diffClassDiagrams(before, after, { positions: true }).changes).toEqual([
      {
        change: 'changed',
        element: 'relation',
        name: 'A → B',
        id: 'r',
        fields: [{ field: 'bends', old: null, new: [{ x: 1, y: 2 }] }],
      },
    ]);
  });
});
