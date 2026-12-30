import { describe, expect, it } from 'vitest';
import { copyDataFlowElements, pasteDataFlowElements } from './clipboard';
import { parseDataFlowDiagram } from './parse';
import { serializeDataFlowDiagram } from './serialize';
import { shop } from './testing-diagrams-shop';
import { boxes } from './testing-layout';
import { validateDataFlowDiagram } from './validate';

describe('copying a part of a data flow diagram', () => {
  it('takes a boundary with what it holds and the flows between them', () => {
    const copy = copyDataFlowElements(shop, ['datacenter'], boxes)!;
    expect(copy.elements.map((e) => [e.id, e.parent])).toEqual([
      ['datacenter', undefined],
      ['checkout', 'datacenter'],
      ['orders', 'datacenter'],
    ]);
    expect(copy.flows.map((f) => f.id)).toEqual(['save']);
    expect(parseDataFlowDiagram(serializeDataFlowDiagram(copy))).toEqual(copy);
    expect(copyDataFlowElements(shop, ['nothing'], boxes)).toBeUndefined();
  });

  it('pastes under new ids and keeps the flows between the copies', () => {
    const copy = copyDataFlowElements(shop, ['datacenter'], boxes)!;
    const { diagram, ids, idOf } = pasteDataFlowElements(shop, copy, boxes);
    expect(ids).toEqual(['data-center', 'take-the-order', 'orders-2', 'take-the-order-orders']);
    expect(idOf.get('checkout')).toBe('take-the-order');
    expect(idOf.get('save')).toBe('take-the-order-orders');
    expect(diagram.elements.slice(0, shop.elements.length)).toEqual(shop.elements);
    expect(diagram.flows.at(-1)).toEqual({
      id: 'take-the-order-orders',
      from: 'take-the-order',
      to: 'orders-2',
      text: 'order',
    });
    expect(diagram.elements.find((e) => e.id === 'orders-2')!.parent).toBe('data-center');
    expect(validateDataFlowDiagram(diagram).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('pastes nothing of an empty copy', () => {
    const empty = { ...shop, elements: [], flows: [] };
    expect(pasteDataFlowElements(shop, empty, boxes)).toEqual({
      diagram: shop,
      ids: [],
      idOf: new Map(),
    });
  });
});
