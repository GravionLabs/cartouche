import { describe, expect, it } from 'vitest';
import { componentDiagramKind } from './kind';
import { layoutComponentDiagram } from './layout';
import { parseComponentDiagram } from './parse';
import { renderComponentDiagramSvg } from './svg';

const diagram = parseComponentDiagram(`kind: component-diagram
version: 1
name: Shop
description: All of it.
elements:
  - { id: back, type: package, name: Back }
  - { id: orders, name: Orders, parent: back }
  - { id: stock, name: Stock, parent: back }
  - { id: web, name: Web }
relations:
  - { id: uses, kind: depends-on, from: orders, to: stock }
  - { id: calls, kind: depends-on, from: web, to: orders }
`);
const part = (ids: string[]) => componentDiagramKind.part!(diagram, ids);
const drawn = layoutComponentDiagram(diagram).elements;

describe('the part of a component diagram', () => {
  it('has the selected elements, those around them and the relations between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['orders', 'web'])!;

    expect(result.elements.map((e) => [e.id, e.parent])).toEqual([
      ['back', undefined],
      ['orders', 'back'],
      ['web', undefined],
    ]);
    expect(result.relations.map((r) => r.id)).toEqual(['calls']);
    expect(result.description).toBeUndefined();
    expect(JSON.stringify(diagram)).toBe(before);
    const { elements } = layoutComponentDiagram(result);
    for (const id of ['orders', 'web']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderComponentDiagramSvg(result)).toContain('Orders');
  });

  it('takes what is inside a selected element', () => {
    const result = part(['back'])!;

    expect(result.elements.map((e) => e.id)).toEqual(['back', 'orders', 'stock']);
    expect(result.relations.map((r) => r.id)).toEqual(['uses']);
    expect(layoutComponentDiagram(result).elements.get('back')).toEqual(drawn.get('back'));
  });

  it('is none without a selected element', () => {
    expect(part([])).toBeUndefined();
    expect(part(['uses', 'gone'])).toBeUndefined();
  });
});
