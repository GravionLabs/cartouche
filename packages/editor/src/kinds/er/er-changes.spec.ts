import { layoutErDiagram, parseErDiagram } from '@gravionlabs/cartouche-er';
import type { Rect } from '@gravionlabs/cartouche-format';
import {
  addAttributeLine,
  addEntityAt,
  addNewEntity,
  attributeLine,
  changeAttributeLine,
  changeBends,
  isArranged,
  moveElements,
  moveRelationshipEnd,
  relate,
  removeElements,
  renameEntity,
  setDirection,
  setSpacing,
} from './er-changes';

const diagram = parseErDiagram(`kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
  - id: order
    name: Order
relationships:
  - id: places
    from: customer
    to: order
    cardinality: { from: one, to: zero-or-many }
`);

describe('changes of an entity-relationship diagram', () => {
  const cardinality = { from: 'one', to: 'many' } as const;
  const overlap = (a: Rect, b: Rect) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it('adds an entity with its relationship where a line was let go', () => {
    const at = { x: 900, y: 700 };
    const { diagram: next, id } = addEntityAt(diagram, { sourceId: 'order', at, cardinality });

    expect(next.entities.at(-1)).toMatchObject({ id, name: 'Entity' });
    expect(next.relationships.at(-1)).toMatchObject({ from: 'order', to: id, cardinality });
    const box = layoutErDiagram(next).elements.get(id!)!;
    expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - at.y)).toBeLessThanOrEqual(1);
  });

  it('moves a new entity on from one it would cover, and moves no other one', () => {
    const before = layoutErDiagram(diagram).elements;
    const { x, y } = before.get('customer')!;

    const { diagram: next, id } = addEntityAt(diagram, {
      sourceId: 'order',
      at: { x: x + 10, y: y + 10 },
      cardinality,
    });

    const after = layoutErDiagram(next).elements;
    for (const other of ['customer', 'order']) {
      expect(after.get(other)).toEqual(before.get(other));
      expect(overlap(after.get(id!)!, after.get(other)!)).toBe(false);
    }
  });

  it('puts a new entity on the grid with a gap', () => {
    const at = { x: 903, y: 707 };
    const { diagram: next } = addEntityAt(diagram, { sourceId: 'order', at, cardinality, gap: 20 });
    const { x, y } = next.entities.at(-1)!.position!;

    expect([Math.abs(x % 20), Math.abs(y % 20)]).toEqual([10, 10]);
  });

  it('adds no entity without its relationship', () => {
    const at = { x: 0, y: 0 };
    const result = addEntityAt(diagram, { sourceId: 'gone', at, cardinality });

    expect(result.diagram).toBe(diagram);
    expect(result.id).toBeUndefined();
  });

  it('stores every position with the first move, and only the moved one differs', () => {
    const before = layoutErDiagram(diagram).elements;
    const next = moveElements(diagram, [{ id: 'order', position: { x: 500, y: 300.4 } }]);
    const [customer, order] = next.entities;

    expect(order!.position).toEqual({ x: 500, y: 300 });
    expect(customer!.position).toEqual({
      x: before.get('customer')!.x,
      y: before.get('customer')!.y,
    });
    expect(isArranged(next)).toBe(true);
    expect(isArranged(diagram)).toBe(false);
  });

  it('changes nothing for a move to where an entity is, or of a relationship', () => {
    const { x, y } = layoutErDiagram(diagram).elements.get('order')!;

    expect(moveElements(diagram, [{ id: 'order', position: { x, y } }])).toBe(diagram);
    expect(moveElements(diagram, [{ id: 'places', position: { x: 1, y: 1 } }])).toBe(diagram);
  });

  it('removes an entity with its relationships, or a relationship alone', () => {
    expect(removeElements(diagram, ['customer']).relationships).toEqual([]);
    expect(removeElements(diagram, ['places']).entities).toHaveLength(2);
    expect(removeElements(diagram, ['unknown'])).toBe(diagram);
  });

  it('adds a relationship and moves its ends', () => {
    const added = relate(
      diagram,
      { sourceId: 'order', targetId: 'order' },
      { from: 'many', to: 'zero-or-one' },
    );

    expect(added.diagram.relationships.at(-1)).toEqual({
      id: added.id,
      from: 'order',
      to: 'order',
      cardinality: { from: 'many', to: 'zero-or-one' },
    });
    const moved = moveRelationshipEnd(diagram, {
      id: 'places',
      sourceId: 'customer',
      targetId: 'customer',
    });
    expect(moved.relationships[0]!.to).toBe('customer');
    expect(
      relate(diagram, { sourceId: 'gone', targetId: 'order' }, { from: 'one', to: 'one' }).id,
    ).toBeUndefined();
  });

  it('names a new entity as no other, and keeps the name for an empty one', () => {
    const once = addNewEntity(diagram).diagram;

    expect(addNewEntity(once).diagram.entities.map((e) => e.name)).toEqual([
      'Customer',
      'Order',
      'Entity',
      'Entity2',
    ]);
    expect(renameEntity(diagram, 'order', '  ')).toBe(diagram);
    expect(renameEntity(diagram, 'order', ' Purchase ').entities[1]!.name).toBe('Purchase');
  });

  it('stores the defaults of the layout as no value', () => {
    expect(setDirection(diagram, 'top-bottom')).toBe(diagram);
    expect(setSpacing(diagram, 'normal')).toBe(diagram);
    const wide = setSpacing(diagram, 'spacious');
    expect(wide.spacing).toBe('spacious');
    expect('spacing' in setSpacing(wide, 'normal')).toBe(false);
    expect(setDirection(diagram, 'left-right').direction).toBe('left-right');
  });

  it('writes an attribute as the line it is read from', () => {
    expect(attributeLine({ name: 'id', type: 'uuid', key: true, unique: true })).toBe(
      'id: uuid key unique',
    );
    expect(attributeLine({ name: 'phone', type: '', optional: true })).toBe('phone optional');
  });

  it('changes nothing for an empty new line, the same line, or an attribute that is gone', () => {
    const added = addAttributeLine(diagram, 'order', 'total: money');
    const next = 'diagram' in added ? added.diagram : diagram;
    const original = next.entities[1]!.attributes[0]!;

    expect(addAttributeLine(diagram, 'order', '  ')).toEqual({ diagram });
    expect(changeAttributeLine(next, 'order', 0, original, 'total: money')).toEqual({
      diagram: next,
    });
    expect(changeAttributeLine(next, 'order', 0, { ...original }, 'sum: money')).toEqual({
      diagram: next,
    });
  });

  it.each([
    ['home phone', 'text', 'home phone: text key', { name: 'home phone', type: 'text', key: true }],
    ['a:b', '', 'a:b optional', { name: 'a:b', type: '', optional: true }],
    ['at', 'timestamp with time zone', 'at: date', { name: 'at', type: 'date' }],
    [
      'at',
      'double precision',
      'since: double precision',
      { name: 'since', type: 'double precision' },
    ],
    ['multi\nline', 'text', 'multi line: int', { name: 'multi\nline', type: 'int' }],
  ])('reads a changed line of "%s: %s": %s', (name, type, line, expected) => {
    const original = { name, type };
    const entity = { ...diagram.entities[1]!, attributes: [original] };
    const before = { ...diagram, entities: [diagram.entities[0]!, entity] };

    const change = changeAttributeLine(before, 'order', 0, original, line);

    expect('diagram' in change && change.diagram.entities[1]!.attributes).toEqual([expected]);
  });
});

describe('the bends of relationships in the editor', () => {
  const bends = [{ x: 500, y: 200 }];
  const [relationship] = diagram.relationships;
  const bent = { ...diagram, relationships: [{ ...relationship!, bends }] };
  const by = (id: string, dx: number) => {
    const { x, y } = layoutErDiagram(bent).elements.get(id)!;
    return { id, position: { x: x + dx, y } };
  };

  it('move with both ends, and stay when one end is moved', () => {
    const both = moveElements(bent, [by('customer', 30), by('order', 30)]);

    expect(both.relationships[0]!.bends).toEqual([{ x: 530, y: 200 }]);
    expect(moveElements(bent, [by('order', 30)]).relationships[0]!.bends).toEqual(bends);
  });

  it('keep the entities where they are drawn when the first one is set', () => {
    const before = layoutErDiagram(diagram).elements;

    const next = changeBends(diagram, { id: 'places', bends });

    expect(next.relationships[0]!.bends).toEqual(bends);
    for (const { id, position } of next.entities) {
      const { x, y } = before.get(id)!;
      expect(position).toEqual({ x, y });
    }
  });

  it('change nothing for an unknown relationship or one of an entity to itself', () => {
    const own = { ...diagram, relationships: [{ ...relationship!, to: relationship!.from }] };

    expect(changeBends(diagram, { id: 'gone', bends })).toBe(diagram);
    expect(changeBends(own, { id: 'places', bends })).toBe(own);
    expect(changeBends(diagram, { id: 'places', bends: [] })).toBe(diagram);
  });

  it('are reason enough to lay out anew, without any position', () => {
    expect(isArranged(bent)).toBe(true);
  });
});
