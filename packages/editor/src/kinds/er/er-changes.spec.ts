import { layoutErDiagram, parseErDiagram } from '@gravionlabs/cartouche-er';
import {
  addAttributeLine,
  addNewEntity,
  attributeLine,
  changeAttributeLine,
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
