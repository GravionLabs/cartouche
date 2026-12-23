import { layoutUseCaseDiagram, parseUseCaseDiagram } from '@gravionlabs/cartouche-uml';
import { addNewElement, moveElements, removeElements, renameElement } from './use-case-changes';

const DIAGRAM = parseUseCaseDiagram(`kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
    parent: shop
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order
    parent: shop
  - id: pay
    name: Pay
    parent: shop
relations:
  - id: orders
    kind: association
    from: customer
    to: order
  - id: includes
    kind: include
    from: order
    to: pay
`);

const rects = (diagram = DIAGRAM) => layoutUseCaseDiagram(diagram).elements;

describe('changes of a use case diagram on the canvas', () => {
  it('moves a system with its use cases, and keeps a parent the format does not mean', () => {
    const { x, y } = rects().get('shop')!;

    const moved = moveElements(DIAGRAM, [{ id: 'shop', position: { x: x + 100, y: y + 20 } }]);

    for (const id of ['shop', 'order', 'pay']) {
      expect(rects(moved).get(id)).toMatchObject({
        x: rects().get(id)!.x + 100,
        y: rects().get(id)!.y + 20,
      });
    }
    expect(rects(moved).get('customer')).toEqual(rects().get('customer'));
    expect(moved.elements[0]!.parent).toBe('shop');
    expect(moved.elements[1]!.position).toBeUndefined();
  });

  it('is the same diagram for a move to where the element is', () => {
    const { x, y } = rects().get('pay')!;

    expect(moveElements(DIAGRAM, [{ id: 'pay', position: { x, y } }])).toBe(DIAGRAM);
  });

  it('removes a system with its use cases and their relations, and a relation alone', () => {
    expect(removeElements(DIAGRAM, ['shop']).elements.map(({ id }) => id)).toEqual(['customer']);
    expect(removeElements(DIAGRAM, ['shop']).relations).toEqual([]);
    expect(removeElements(DIAGRAM, ['includes']).relations.map(({ id }) => id)).toEqual(['orders']);
  });

  it('gives a new element a name no element has', () => {
    const once = addNewElement(DIAGRAM, 'actor').diagram;
    const twice = addNewElement(once, 'actor').diagram;

    expect(twice.elements.slice(-2).map(({ name }) => name)).toEqual(['Actor', 'Actor 2']);
  });

  it('keeps the name when the new one is empty', () => {
    expect(renameElement(DIAGRAM, 'pay', '  ')).toBe(DIAGRAM);
  });
});
