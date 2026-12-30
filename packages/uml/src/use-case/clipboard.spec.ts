import { describe, expect, it } from 'vitest';
import { copyUseCaseElements, pasteUseCaseElements } from './clipboard';
import { layoutUseCaseDiagram } from './layout';
import type { UseCaseDiagram } from './model';
import { parseUseCaseDiagram } from './parse';
import { serializeUseCaseDiagram } from './serialize';

const SHOP: UseCaseDiagram = parseUseCaseDiagram(`kind: use-case-diagram
version: 1
name: Shop
elements:
  - { id: customer, type: actor, name: Customer, stereotype: person }
  - { id: shop, type: system, name: Shop }
  - { id: order, name: Order, parent: shop, description: Buys something }
  - { id: pay, name: Pay, parent: shop }
relations:
  - { id: orders, kind: association, from: customer, to: order }
  - { id: paying, kind: include, from: order, to: pay, label: always }
`);

const ids = ({ elements }: UseCaseDiagram) => elements.map((e) => e.id);

describe('copying use case elements', () => {
  it('takes a system with its use cases and the relations between them', () => {
    const copy = copyUseCaseElements(SHOP, ['shop'])!;

    expect(ids(copy)).toEqual(['shop', 'order', 'pay']);
    expect(copy.relations.map((r) => r.id)).toEqual(['paying']);
    expect(copy.elements[0]!.position).toBeUndefined();
    expect(copy.elements[1]).toMatchObject({ parent: 'shop', description: 'Buys something' });
    // The text of the clipboard can be read again.
    expect(parseUseCaseDiagram(serializeUseCaseDiagram(copy))).toEqual(copy);
  });

  it('takes a use case without its system, and nothing for no element', () => {
    expect(copyUseCaseElements(SHOP, ['pay'])!.elements[0]!.parent).toBeUndefined();
    expect(copyUseCaseElements(SHOP, ['paying', 'unknown'])).toBeUndefined();
  });
});

describe('pasting use case elements', () => {
  it('adds them with new ids, in systems and with their relations', () => {
    const {
      diagram,
      ids: added,
      idOf,
    } = pasteUseCaseElements(SHOP, copyUseCaseElements(SHOP, ['customer', 'shop'])!);

    expect(ids(diagram).slice(4)).toEqual(['customer-2', 'shop-2', 'order-2', 'pay-2']);
    expect(diagram.elements[4]).toMatchObject({ type: 'actor', stereotype: 'person' });
    expect(diagram.elements.find((e) => e.id === 'order-2')!.parent).toBe('shop-2');
    expect(diagram.relations.slice(2)).toMatchObject([
      { kind: 'association', from: 'customer-2', to: 'order-2' },
      { kind: 'include', from: 'order-2', to: 'pay-2', label: 'always' },
    ]);
    expect(added).toEqual([
      ...ids(diagram).slice(4),
      ...diagram.relations.slice(2).map((r) => r.id),
    ]);
    expect(idOf.get('shop')).toBe('shop-2');
    expect(idOf.get('paying')).toBe(diagram.relations[3]!.id);
    expect(diagram.elements.slice(0, 4)).toEqual(SHOP.elements);
  });

  it('puts a copied use case into the system of its original', () => {
    const { diagram } = pasteUseCaseElements(SHOP, copyUseCaseElements(SHOP, ['pay'])!);

    expect(diagram.elements.at(-1)).toMatchObject({ name: 'Pay', parent: 'shop' });
  });

  it('puts them around the middle of the view in a diagram without the originals', () => {
    const empty: UseCaseDiagram = { ...SHOP, elements: [], relations: [] };

    const { diagram } = pasteUseCaseElements(empty, copyUseCaseElements(SHOP, ['shop'])!, {
      x: 1000,
      y: 1000,
    });

    const shop = layoutUseCaseDiagram(diagram).elements.get('shop')!;
    expect(Math.abs(shop.x + shop.width / 2 - 1000)).toBeLessThan(shop.width);
  });
});
