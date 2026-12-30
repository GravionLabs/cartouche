import { overlaps } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { copyComponentElements, pasteComponentElements } from './clipboard';
import { layoutComponentDiagram } from './layout';
import { parseComponentDiagram } from './parse';
import { serializeComponentDiagram } from './serialize';

const diagram = parseComponentDiagram(`kind: component-diagram
version: 1
name: Shop
elements:
  - id: shop
    type: package
    name: Shop
  - id: orders
    name: Orders
    stereotype: service
    description: Takes orders
    color: blue
    parent: shop
  - id: cart
    name: Cart
    parent: orders
    position: { x: 80, y: 160 }
  - id: api
    type: interface
    name: Orders API
    parent: shop
    position: { x: 400, y: 80 }
  - { id: web, name: Web, position: { x: 900, y: 80 } }
relations:
  - { id: offers, kind: provides, from: orders, to: api, label: REST }
  - { id: uses, kind: requires, from: web, to: api }
`);

const element = (d: typeof diagram, id: string) => d.elements.find((e) => e.id === id)!;

describe('copying a part of a component diagram', () => {
  it('takes an element with those inside and the relations between them', () => {
    const copy = copyComponentElements(diagram, ['shop'])!;

    expect(copy.elements.map((e) => [e.id, e.parent])).toEqual([
      ['shop', undefined],
      ['orders', 'shop'],
      ['cart', 'orders'],
      ['api', 'shop'],
    ]);
    expect(copy.relations.map((r) => r.id)).toEqual(['offers']);
    expect(parseComponentDiagram(serializeComponentDiagram(copy))).toEqual(copy);
  });

  it('takes nothing without a selected element', () => {
    expect(copyComponentElements(diagram, ['offers'])).toBeUndefined();
  });

  it('pastes under new ids, inside each other as they were', () => {
    const {
      diagram: next,
      ids,
      idOf,
    } = pasteComponentElements(diagram, copyComponentElements(diagram, ['shop'])!);

    expect(ids).toEqual(['shop-2', 'orders-2', 'cart-2', 'orders-api', 'orders-orders-api']);
    const line = copyComponentElements(diagram, ['shop'])!.relations[0]!;
    expect(idOf.get('shop')).toBe('shop-2');
    expect(idOf.get(line.id)).toBe('orders-orders-api');
    expect(element(next, 'orders-2')).toMatchObject({
      parent: 'shop-2',
      stereotype: 'service',
      description: 'Takes orders',
      color: 'blue',
    });
    expect(element(next, 'cart-2').parent).toBe('orders-2');
    expect(element(next, 'orders-api').type).toBe('interface');
    expect(next.relations.at(-1)).toMatchObject({
      kind: 'provides',
      from: 'orders-2',
      to: 'orders-api',
      label: 'REST',
    });
    expect(next.elements.slice(0, diagram.elements.length)).toEqual(diagram.elements);
    const { elements } = layoutComponentDiagram(next);
    for (const other of ['shop', 'web']) {
      expect(overlaps(elements.get('shop-2')!, elements.get(other)!)).toBe(false);
    }
  });

  it('puts the copy of an element inside another into the same one', () => {
    const { diagram: next } = pasteComponentElements(
      diagram,
      copyComponentElements(diagram, ['cart'])!,
    );

    expect(element(next, 'cart-2').parent).toBe('orders');
    const { elements } = layoutComponentDiagram(next);
    expect(overlaps(elements.get('cart-2')!, elements.get('cart')!)).toBe(false);
  });

  it('pastes into another diagram around the middle of the view', () => {
    const empty = parseComponentDiagram('kind: component-diagram\nversion: 1\nname: Empty\n');

    const { diagram: next, ids } = pasteComponentElements(
      empty,
      copyComponentElements(diagram, ['web'])!,
      { x: 500, y: 500 },
    );

    expect(ids).toEqual(['web']);
    const rect = layoutComponentDiagram(next).elements.get('web')!;
    expect(rect.x + rect.width / 2).toBeCloseTo(500, -1);
    expect(rect.y + rect.height / 2).toBeCloseTo(500, -1);
  });
});
