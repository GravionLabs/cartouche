import { describe, expect, it } from 'vitest';
import { copyErElements, pasteErElements } from './clipboard';
import { alignEntities, distributeEntities } from './edits';
import { layoutErDiagram } from './layout';
import type { ErDiagram } from './model';
import { parseErDiagram } from './parse';
import { serializeErDiagram } from './serialize';

const SHOP = parseErDiagram(`kind: er-diagram
version: 1
name: Shop
entities:
  - id: customer
    name: Customer
    attributes:
      - { name: id, type: uuid, key: true }
    position: { x: 0, y: 0 }
  - { id: order, name: Order, position: { x: 30, y: 400 } }
  - { id: item, name: Item, position: { x: 700, y: 40 } }
relationships:
  - id: places
    from: customer
    to: order
    label: places
    cardinality: { from: one, to: many }
  - id: holds
    from: order
    to: item
    cardinality: { from: one, to: many }
`);

const automatic = (diagram: ErDiagram): ErDiagram => ({
  ...diagram,
  entities: diagram.entities.map(({ id, name, attributes }) => ({ id, name, attributes })),
});
const rects = (diagram: ErDiagram) => layoutErDiagram(diagram).elements;

describe('copy and paste of entities', () => {
  it('copies the entities with the relationships between them only', () => {
    const copy = copyErElements(automatic(SHOP), ['customer', 'order', 'holds'])!;

    expect(copy.entities.map((e) => e.id)).toEqual(['customer', 'order']);
    expect(copy.relationships.map((r) => r.id)).toEqual(['places']);
    expect(copy.entities.every((e) => e.position)).toBe(true);
    expect(parseErDiagram(serializeErDiagram(copy))).toEqual(copy);
    expect(copyErElements(SHOP, ['places'])).toBeUndefined();
    expect(copyErElements(SHOP, [])).toBeUndefined();
  });

  it('pastes them beside the originals under new ids', () => {
    const copy = copyErElements(SHOP, ['customer', 'order'])!;

    const { diagram, ids, idOf } = pasteErElements(SHOP, copy);

    expect(ids).toEqual(['customer-2', 'order-2', 'customer-order']);
    expect([...idOf]).toEqual([
      ['customer', 'customer-2'],
      ['order', 'order-2'],
      ['places', 'customer-order'],
    ]);
    expect(diagram.entities.slice(0, 3)).toEqual(SHOP.entities);
    expect(diagram.relationships.at(-1)).toMatchObject({
      from: 'customer-2',
      to: 'order-2',
      label: 'places',
    });
    const placed = rects(diagram);
    expect(placed.get('customer-2')!.x).toBeGreaterThan(placed.get('order')!.x);
    expect(placed.get('order-2')!.y - placed.get('customer-2')!.y).toBe(400);
    const again = pasteErElements(diagram, copy);
    expect(new Set([...ids, ...again.ids]).size).toBe(6);
  });

  it('pastes them around the middle into a diagram without their originals', () => {
    const empty: ErDiagram = { ...SHOP, entities: [], relationships: [] };

    const { diagram } = pasteErElements(empty, copyErElements(SHOP, ['item'])!, {
      x: 1000,
      y: 500,
    });

    const rect = rects(diagram).get('item')!;
    expect(rect.x + rect.width / 2).toBeCloseTo(1000, -1);
    expect(rect.y + rect.height / 2).toBeCloseTo(500, -1);
  });

  it('moves nothing the automatic layout has placed', () => {
    const before = automatic(SHOP);

    const { diagram } = pasteErElements(before, copyErElements(before, ['item'])!);

    for (const { id } of before.entities) {
      expect(rects(diagram).get(id)).toEqual(rects(before).get(id));
    }
  });

  it('changes nothing for an empty copy', () => {
    const empty: ErDiagram = { ...SHOP, entities: [], relationships: [] };
    expect(pasteErElements(SHOP, empty).diagram).toBe(SHOP);
  });
});

describe('align and distribute entities', () => {
  const all = ['customer', 'order', 'item'];
  const at = (diagram: ErDiagram) => diagram.entities.map((e) => e.position!);

  it('aligns two or more, and only them', () => {
    expect(at(alignEntities(SHOP, ['customer', 'order'], 'left'))).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 400 },
      { x: 700, y: 40 },
    ]);
    expect(at(alignEntities(SHOP, all, 'top')).map((p) => p.y)).toEqual([0, 0, 0]);
    expect(alignEntities(SHOP, ['customer', 'places'], 'left')).toBe(SHOP);
  });

  it('distributes three or more with equal gaps', () => {
    const next = distributeEntities(SHOP, all, 'across');
    const [a, b, c] = ['customer', 'order', 'item'].map((id) => rects(next).get(id)!);

    expect(Math.abs(b!.x - (a!.x + a!.width) - (c!.x - (b!.x + b!.width)))).toBeLessThanOrEqual(1);
    expect(distributeEntities(SHOP, ['customer', 'order'], 'across')).toBe(SHOP);
  });

  it('stores where every entity is, so that the others stay', () => {
    const before = automatic(SHOP);

    const next = alignEntities(before, ['customer', 'order'], 'top');

    expect(rects(next).get('item')).toEqual(rects(before).get('item'));
    expect(next.entities.every((e) => e.position)).toBe(true);
  });
});

describe('pasting relationships with bends', () => {
  const BENT: ErDiagram = {
    ...SHOP,
    relationships: SHOP.relationships.map((r) => ({
      ...r,
      bends: [
        { x: 300, y: 100 },
        { x: 300, y: 250 },
      ],
    })),
  };

  it('moves the bends with the pasted block', () => {
    const { diagram } = pasteErElements(BENT, copyErElements(BENT, ['customer', 'order'])!);

    const { x, y } = diagram.entities.find((e) => e.id === 'customer-2')!.position!;
    // The original stands at 0, 0.
    expect({ x, y }).not.toEqual({ x: 0, y: 0 });
    expect(diagram.relationships.at(-1)!.bends).toEqual([
      { x: 300 + x, y: 100 + y },
      { x: 300 + x, y: 250 + y },
    ]);
  });

  it('gives pasted relationships none when the block gets no place', () => {
    // A position here would move what the layout places.
    const target: ErDiagram = {
      ...SHOP,
      entities: [{ id: 'here', name: 'Here', attributes: [] }],
      relationships: [],
    };

    const { diagram } = pasteErElements(target, copyErElements(BENT, ['customer', 'order'])!);

    expect(diagram.entities.at(-1)!.position).toBeUndefined();
    expect(diagram.relationships).toHaveLength(1);
    expect(diagram.relationships[0]).not.toHaveProperty('bends');
  });
});
