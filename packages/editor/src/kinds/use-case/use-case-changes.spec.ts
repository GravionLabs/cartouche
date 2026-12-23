import { layoutUseCaseDiagram, parseUseCaseDiagram } from '@gravionlabs/cartouche-uml';
import { chosenParent, droppedElements, markedTarget } from '../nested-changes';
import {
  addNewElement,
  moveElements,
  removeElements,
  renameElement,
  USE_CASE_NESTING,
} from './use-case-changes';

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

/** An empty system beside one with two use cases, and a use case in none. */
const DROPS = parseUseCaseDiagram(`kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: customer
    type: actor
    name: Customer
    position: { x: 0, y: 100 }
  - id: shop
    type: system
    name: Shop
  - id: order
    name: Order
    parent: shop
    position: { x: 200, y: 100 }
  - id: pay
    name: Pay
    parent: shop
    position: { x: 200, y: 200 }
  - id: back
    type: system
    name: Back office
    position: { x: 500, y: 80 }
  - id: ship
    name: Ship
    position: { x: 800, y: 100 }
relations:
  - id: orders
    kind: association
    from: customer
    to: order
`);

describe('use cases dropped into and out of a system', () => {
  const middle = (id: string, diagram = DROPS) => {
    const { x, y, width, height } = rects(diagram).get(id)!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  const drop = (ids: readonly string[], at: { x: number; y: number }, diagram = DROPS) =>
    droppedElements(
      USE_CASE_NESTING,
      diagram,
      ids.map((id, i) => ({ id, position: { x: at.x, y: at.y + i * 60 }, at })),
    );
  const parents = (diagram: typeof DROPS) =>
    Object.fromEntries(diagram.elements.map(({ id, parent }) => [id, parent]));
  const untouched = (next: typeof DROPS, ...ids: string[]) => {
    for (const id of ids) expect(rects(next).get(id)).toEqual(rects(DROPS).get(id));
  };

  it('puts a use case into an empty system, which grows around it', () => {
    const at = middle('back');

    const { diagram, message } = drop(['ship'], at);

    expect(parents(diagram)['ship']).toBe('back');
    expect(message).toBe('Ship moved into Back office');
    const [system, ship] = [rects(diagram).get('back')!, rects(diagram).get('ship')!];
    expect(system.x).toBeLessThan(ship.x);
    expect(system.y).toBeLessThan(ship.y);
    untouched(diagram, 'customer', 'shop', 'order', 'pay');
    expect(diagram.relations).toBe(DROPS.relations);
  });

  it('takes several use cases out of their system, which shrinks and stays where it was', () => {
    const { diagram, message } = drop(['order', 'pay'], { x: 1000, y: 400 });

    expect(parents(diagram)).toMatchObject({ order: undefined, pay: undefined });
    expect(message).toBe('Order and Pay moved out of Shop');
    const [was, now] = [rects(DROPS).get('shop')!, rects(diagram).get('shop')!];
    expect(now).toMatchObject({ x: was.x, y: was.y });
    expect(now.height).toBeLessThan(was.height);
    untouched(diagram, 'customer', 'back', 'ship');
    expect(diagram.relations).toBe(DROPS.relations);
  });

  it('marks a system for use cases only, also for several', () => {
    const at = middle('back');

    for (const ids of [['ship'], ['order', 'pay']]) {
      expect(markedTarget(USE_CASE_NESTING, DROPS, { ids, at })).toBe('back');
    }
    for (const id of ['customer', 'shop']) {
      expect(markedTarget(USE_CASE_NESTING, DROPS, { ids: [id], at })).toBeUndefined();
      expect(parents(drop([id], at).diagram)[id]).toBeUndefined();
    }
  });

  it('keeps a parent the format does not mean when an element is dropped', () => {
    const odd = {
      ...DROPS,
      elements: DROPS.elements.map((e) => (e.id === 'customer' ? { ...e, parent: 'shop' } : e)),
    };

    const { diagram } = drop(['customer'], middle('back', odd), odd);

    expect(parents(diagram)['customer']).toBe('shop');
  });

  it('puts a use case into a system and out of it without a pointer', () => {
    const into = chosenParent(USE_CASE_NESTING, DROPS, ['ship'], 'shop');
    const out = chosenParent(USE_CASE_NESTING, into.diagram, ['ship'], '');

    expect(parents(into.diagram)['ship']).toBe('shop');
    expect(into.message).toBe('Ship moved into Shop');
    untouched(into.diagram, 'customer', 'order', 'pay', 'back');
    expect(parents(out.diagram)['ship']).toBeUndefined();
    expect(out.message).toBe('Ship moved out of Shop');
  });
});
