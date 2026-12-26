import { describe, expect, it } from 'vitest';
import { useCaseDiagramKind } from './kind';
import { layoutUseCaseDiagram } from './layout';
import { parseUseCaseDiagram } from './parse';
import { renderUseCaseDiagramSvg } from './svg';

const diagram = parseUseCaseDiagram(`kind: use-case-diagram
version: 1
name: Shop
description: All of it.
elements:
  - { id: shop, type: system, name: Shop }
  - { id: buy, name: Buy, parent: shop }
  - { id: pay, name: Pay, parent: shop }
  - { id: customer, type: actor, name: Customer }
relations:
  - { id: buys, kind: association, from: customer, to: buy }
  - { id: needs, kind: include, from: buy, to: pay }
`);
const part = (ids: string[]) => useCaseDiagramKind.part!(diagram, ids);
const drawn = layoutUseCaseDiagram(diagram).elements;

describe('the part of a use case diagram', () => {
  it('has the selected elements, their systems and the relations between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['buy', 'customer'])!;

    expect(result.elements.map((e) => [e.id, e.parent])).toEqual([
      ['shop', undefined],
      ['buy', 'shop'],
      ['customer', undefined],
    ]);
    expect(result.relations.map((r) => r.id)).toEqual(['buys']);
    expect(result.description).toBeUndefined();
    expect(JSON.stringify(diagram)).toBe(before);
    const { elements } = layoutUseCaseDiagram(result);
    for (const id of ['buy', 'customer']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderUseCaseDiagramSvg(result)).toContain('Customer');
  });

  it('takes the use cases in a selected system', () => {
    const result = part(['shop'])!;

    expect(result.elements.map((e) => e.id)).toEqual(['shop', 'buy', 'pay']);
    expect(result.relations.map((r) => r.id)).toEqual(['needs']);
    expect(layoutUseCaseDiagram(result).elements.get('shop')).toEqual(drawn.get('shop'));
  });

  it('is none without a selected element', () => {
    expect(part([])).toBeUndefined();
    expect(part(['buys', 'gone'])).toBeUndefined();
  });
});
