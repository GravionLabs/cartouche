import { describe, expect, it } from 'vitest';
import { erDiagramKind } from './kind';
import { layoutErDiagram } from './layout';
import { parseErDiagram } from './parse';
import { renderErDiagramSvg } from './svg';

const diagram = parseErDiagram(`kind: er-diagram
version: 1
name: Shop
description: All of it.
direction: left-right
entities:
  - { id: customer, name: Customer }
  - { id: order, name: Order }
  - { id: line, name: Line }
relationships:
  - { id: places, from: customer, to: order, cardinality: { from: one, to: many } }
  - { id: has, from: order, to: line, cardinality: { from: one, to: many } }
`);
const part = (ids: string[]) => erDiagramKind.part!(diagram, ids);

describe('the part of an entity-relationship diagram', () => {
  it('has the selected entities where they are and the relationships between them', () => {
    const before = JSON.stringify(diagram);
    const result = part(['order', 'line', 'places'])!;

    expect(result.entities.map((e) => e.id)).toEqual(['order', 'line']);
    expect(result.relationships.map((r) => r.id)).toEqual(['has']);
    expect(result.description).toBeUndefined();
    expect(result.direction).toBe('left-right');
    expect(JSON.stringify(diagram)).toBe(before);
    const drawn = layoutErDiagram(diagram).elements;
    const { elements } = layoutErDiagram(result);
    for (const id of ['order', 'line']) expect(elements.get(id)).toEqual(drawn.get(id));
    expect(renderErDiagramSvg(result)).toContain('Order');
  });

  it('is none without a selected entity', () => {
    expect(part([])).toBeUndefined();
    expect(part(['places', 'gone'])).toBeUndefined();
  });
});
