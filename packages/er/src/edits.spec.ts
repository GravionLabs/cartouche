import { describe, expect, it } from 'vitest';
import {
  addAttribute,
  addEntity,
  addRelationship,
  alignEntities,
  changeAttribute,
  changeEntity,
  changeRelationship,
  clearPositions,
  type ErDiagram,
  erDiagramKind,
  moveAttribute,
  moveBendsAlong,
  moveEntity,
  moveRelationship,
  removeAttribute,
  removeEntity,
  removeRelationship,
  setDirection,
  setSpacing,
} from '@gravionlabs/cartouche-er';

/** Frozen all the way down, so that an edit that writes into its input fails. */
const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

const cardinality = { from: 'one', to: 'many' } as const;

const diagram: ErDiagram = freeze({
  kind: 'er-diagram',
  version: 1,
  name: 'Shop',
  entities: [
    {
      id: 'customer',
      name: 'Customer',
      attributes: [
        { name: 'id', type: 'uuid', key: true },
        { name: 'phone', type: '' },
      ],
      position: { x: 1, y: 2 },
    },
    { id: 'order', name: 'Order', attributes: [] },
  ],
  relationships: [
    { id: 'places', from: 'customer', to: 'order', cardinality },
    { id: 'again', from: 'order', to: 'order', cardinality },
  ],
});

const names = (d: ErDiagram) => d.entities[0]!.attributes.map((a) => a.name);
const lastEntity = (d: ErDiagram) => d.entities.at(-1)!;

describe('edits of entity-relationship diagrams', () => {
  it('adds an entity with an id made from its name', () => {
    const added = addEntity(diagram, { name: 'Order Line (Überblick)', description: '' });
    expect(lastEntity(added)).toStrictEqual({
      id: 'order-line-uberblick',
      name: 'Order Line (Überblick)',
      attributes: [],
    });
    expect(lastEntity(addEntity(diagram, { name: '注文' })).id).toBe('注文');
    expect(lastEntity(addEntity(diagram, { name: '!?' })).id).toBe('entity');
  });

  it('gives a new id when one is taken, also by a dangling reference', () => {
    const twice = addEntity(addEntity(diagram, { name: 'Order' }), { name: 'order' });
    expect(twice.entities.map((e) => e.id)).toEqual(['customer', 'order', 'order-2', 'order-3']);
    const dangling = {
      ...diagram,
      relationships: [{ id: 'r', from: 'item', to: 'order', cardinality }],
    };
    expect(lastEntity(addEntity(dangling, { name: 'Item' })).id).toBe('item-2');
  });

  it('adds a relationship with an id made from the names of its entities', () => {
    const fields = { from: 'customer', to: 'order', cardinality, identifying: false };
    const added = addRelationship(addRelationship(diagram, fields), fields);
    expect(added.relationships.slice(2)).toStrictEqual([
      { id: 'customer-order', from: 'customer', to: 'order', cardinality },
      { id: 'customer-order-2', from: 'customer', to: 'order', cardinality },
    ]);
  });

  it('changes an entity and a relationship, unsetting empty fields', () => {
    const changed = changeEntity(diagram, 'order', { name: 'Sale', color: 'red' });
    expect(changed.entities[1]).toStrictEqual({
      id: 'order',
      name: 'Sale',
      attributes: [],
      color: 'red',
    });
    const labeled = changeRelationship(diagram, 'places', {
      label: 'places',
      identifying: true,
      to: 'customer',
    });
    expect(labeled.relationships[0]).toMatchObject({ label: 'places', to: 'customer' });
    expect(
      changeRelationship(labeled, 'places', { label: '', identifying: false }).relationships[0],
    ).toStrictEqual({ id: 'places', from: 'customer', to: 'customer', cardinality });
  });

  it('moves an entity to whole numbers', () => {
    expect(moveEntity(diagram, 'order', { x: 3.6, y: -0.2 }).entities[1]!.position).toStrictEqual({
      x: 4,
      y: 0,
    });
  });

  it('adds, changes, moves and removes attributes', () => {
    const added = addAttribute(diagram, 'customer', { name: 'email', type: '', unique: false });
    expect(added.entities[0]!.attributes[2]).toStrictEqual({ name: 'email', type: '' });
    const changed = changeAttribute(added, 'customer', 0, { key: false, type: undefined });
    expect(changed.entities[0]!.attributes[0]).toStrictEqual({ name: 'id', type: '' });
    expect(names(moveAttribute(added, 'customer', 2, 0))).toEqual(['email', 'id', 'phone']);
    expect(names(moveAttribute(added, 'customer', 0, 2))).toEqual(['phone', 'email', 'id']);
    expect(names(removeAttribute(added, 'customer', 1))).toEqual(['id', 'email']);
  });

  it('moves and removes a relationship', () => {
    expect(moveRelationship(diagram, 'again', 0).relationships.map((r) => r.id)).toEqual([
      'again',
      'places',
    ]);
    expect(removeRelationship(diagram, 'places').relationships.map((r) => r.id)).toEqual(['again']);
  });

  it('removes an entity with its relationships', () => {
    const removed = removeEntity(diagram, 'order');
    expect(removed.entities.map((e) => e.id)).toEqual(['customer']);
    expect(removed.relationships).toEqual([]);
    expect(removeEntity(diagram, 'customer').relationships.map((r) => r.id)).toEqual(['again']);
  });

  it('clears positions and sets direction and spacing', () => {
    expect(clearPositions(diagram).entities[0]).not.toHaveProperty('position');
    const set = setSpacing(setDirection(diagram, 'left-right'), 'compact');
    expect(set).toMatchObject({ direction: 'left-right', spacing: 'compact' });
    expect(setSpacing(setDirection(set, undefined), undefined)).toStrictEqual(diagram);
  });

  it('returns the diagram it got when nothing changes', () => {
    const cleared = clearPositions(diagram);
    const edits: ((d: ErDiagram) => ErDiagram)[] = [
      (d) => addEntity(d, { name: '' }),
      (d) => changeEntity(d, 'none', { name: 'X' }),
      (d) => changeEntity(d, 'customer', { name: '', attributes: undefined, description: '' }),
      (d) => changeEntity(d, 'customer', { attributes: diagram.entities[0]!.attributes }),
      (d) => moveEntity(d, 'customer', { x: 1.2, y: 2 }),
      (d) => removeEntity(d, 'none'),
      (d) => addAttribute(d, 'none', { name: 'a', type: '' }),
      (d) => addAttribute(d, 'order', { name: '', type: '' }),
      (d) => changeAttribute(d, 'customer', 0, { key: true, type: 'uuid' }),
      (d) => changeAttribute(d, 'customer', 9, { name: 'x' }),
      (d) => moveAttribute(d, 'customer', 0, 0),
      (d) => moveAttribute(d, 'customer', 0, 2),
      (d) => moveAttribute(d, 'customer', -1, 0),
      (d) => removeAttribute(d, 'customer', 9),
      (d) => addRelationship(d, { from: 'customer', to: 'none', cardinality }),
      (d) => changeRelationship(d, 'places', { to: 'none' }),
      (d) => changeRelationship(d, 'places', { cardinality: { ...cardinality }, from: '' }),
      (d) => moveRelationship(d, 'none', 0),
      (d) => moveRelationship(d, 'places', 2),
      (d) => removeRelationship(d, 'none'),
      (d) => setDirection(d, undefined),
      (d) => setSpacing(d, undefined),
    ];
    for (const edit of edits)
      expect({ [String(edit)]: edit(diagram) === diagram }).toEqual({ [String(edit)]: true });
    expect(clearPositions(cleared)).toBe(cleared);
  });

  it('gives diagrams that can be written and read again', () => {
    const edited = addRelationship(addEntity(diagram, { name: 'Item' }), {
      from: 'order',
      to: 'item',
      cardinality,
    });
    expect(erDiagramKind.parse(erDiagramKind.serialize(edited)).model).toStrictEqual(edited);
  });
});

describe('the bends of relationships', () => {
  const BENDS = [
    { x: 300, y: 100 },
    { x: 300, y: 250 },
  ];
  const moved = (by: number) => BENDS.map(({ x, y }) => ({ x: x + by, y }));
  const bent: ErDiagram = freeze({
    kind: 'er-diagram',
    version: 1,
    name: 'Bent',
    entities: ['a', 'b', 'c'].map((id, i) => ({
      id,
      name: id,
      attributes: [],
      position: { x: 0, y: i * 300 },
    })),
    relationships: [{ id: 'r', from: 'a', to: 'b', cardinality, bends: BENDS }],
  });
  const shifted = (by: Record<string, number>) =>
    Object.entries(by).reduce((next, [id, dx]) => {
      const { x, y } = next.entities.find((e) => e.id === id)!.position!;
      return moveEntity(next, id, { x: x + dx, y });
    }, bent);
  const bendsOf = (of: ErDiagram) => of.relationships[0]!.bends;

  it('move along when both ends move by the same distance', () => {
    expect(bendsOf(moveBendsAlong(bent, shifted({ a: 40, b: 40 })))).toEqual(moved(40));
  });

  it.each([
    ['only one end moves', { a: 40 }],
    ['the ends move by different distances', { a: 40, b: 41 }],
    ['another entity moves', { c: 40 }],
  ])('stay when %s', (_, by) => {
    expect(bendsOf(moveBendsAlong(bent, shifted(by)))).toEqual(BENDS);
  });

  it('move along when both ends are aligned by the same distance', () => {
    const offset = moveEntity(bent, 'c', { x: 40, y: 600 });

    expect(bendsOf(alignEntities(offset, ['a', 'b', 'c'], 'right'))).toEqual(moved(40));
  });

  it('go when an end is put on another entity', () => {
    expect(changeRelationship(bent, 'r', { to: 'c' }).relationships[0]).not.toHaveProperty('bends');
    expect(changeRelationship(bent, 'r', { from: 'c' }).relationships[0]).not.toHaveProperty(
      'bends',
    );
  });

  it.each([
    ['the label', { label: 'has' }],
    ['a cardinality', { cardinality: { from: 'many', to: 'many' } as const }],
    ['whether it identifies', { identifying: true }],
    ['the ends to what they are', { from: 'a', to: 'b' }],
  ])('stay when %s changes', (_, changes) => {
    expect(bendsOf(changeRelationship(bent, 'r', changes))).toEqual(BENDS);
  });

  it('are removed by laying out anew, also without any position', () => {
    const unplaced = {
      ...bent,
      entities: bent.entities.map(({ id, name, attributes }) => ({ id, name, attributes })),
    };

    expect(clearPositions(unplaced).relationships[0]).not.toHaveProperty('bends');
  });
});
