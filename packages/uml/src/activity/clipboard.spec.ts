import { describe, expect, it } from 'vitest';
import { copyActivityElements, pasteActivityElements } from './clipboard';
import { layoutActivityDiagram } from './layout';
import { parseActivityDiagram } from './parse';
import { serializeActivityDiagram } from './serialize';

const diagram = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: start, type: initial }
  - { id: check, name: Check, description: look at it, color: blue }
  - { id: paid, type: decision, name: Paid? }
  - { id: split, type: fork }
flows:
  - { id: begin, from: start, to: check }
  - { id: then, from: check, to: paid }
  - { id: yes, from: paid, to: split, guard: paid }
`);

const overlapping = (a: DOMRectLike, b: DOMRectLike) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
type DOMRectLike = { x: number; y: number; width: number; height: number };

describe('copying a part of an activity diagram', () => {
  it('takes the selected nodes, where they are drawn, and the flows between them', () => {
    const copy = copyActivityElements(diagram, ['check', 'paid', 'begin'])!;
    const { elements } = layoutActivityDiagram(diagram);

    expect(copy.nodes.map((n) => n.id)).toEqual(['check', 'paid']);
    expect(copy.nodes[0]).toMatchObject({ description: 'look at it', color: 'blue' });
    expect(copy.nodes[0]!.position).toEqual({
      x: elements.get('check')!.x,
      y: elements.get('check')!.y,
    });
    expect(copy.flows.map((f) => f.id)).toEqual(['then']);
    expect(parseActivityDiagram(serializeActivityDiagram(copy))).toEqual(copy);
  });

  it('copies nothing without a node', () => {
    expect(copyActivityElements(diagram, [])).toBeUndefined();
    expect(copyActivityElements(diagram, ['then', 'gone'])).toBeUndefined();
  });

  it('pastes under new ids and covers nothing', () => {
    const copy = copyActivityElements(diagram, ['paid', 'split'])!;
    const { diagram: next, ids, idOf } = pasteActivityElements(diagram, copy);

    expect(ids).toHaveLength(3);
    expect([...idOf.keys()]).toEqual(['paid', 'split', 'yes']);
    expect(idOf.get('yes')).toBe(next.flows.at(-1)!.id);
    expect(next.nodes.slice(0, 4)).toEqual(diagram.nodes);
    expect(next.flows.slice(0, 3)).toEqual(diagram.flows);
    expect(new Set([...next.nodes, ...next.flows].map((e) => e.id)).size).toBe(10);
    expect(next.flows.at(-1)).toMatchObject({ from: ids[0], to: ids[1], guard: 'paid' });
    const { elements } = layoutActivityDiagram(next);
    for (const added of ids.slice(0, 2)) {
      for (const { id } of diagram.nodes) {
        expect(overlapping(elements.get(added)!, elements.get(id)!)).toBe(false);
      }
    }
  });

  it('pastes into an empty diagram around the middle', () => {
    const copy = copyActivityElements(diagram, ['check'])!;
    const empty = { ...diagram, nodes: [], flows: [] };

    const { diagram: next, ids } = pasteActivityElements(empty, copy, { x: 500, y: 300 });

    const rect = layoutActivityDiagram(next).elements.get(ids[0]!)!;
    expect(Math.abs(rect.x + rect.width / 2 - 500)).toBeLessThanOrEqual(1);
    expect(Math.abs(rect.y + rect.height / 2 - 300)).toBeLessThanOrEqual(1);
  });
});

describe('the lane of a copied node', () => {
  const laned = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
lanes: [{ id: sales, name: Sales }, { id: stock, name: Stock }]
nodes:
  - { id: check, name: Check, lane: sales }
  - { id: pack, name: Pack, lane: stock }
`);
  const copy = copyActivityElements(laned, ['check', 'pack'])!;
  const lanesOfPasted = (target: typeof laned) => {
    const { diagram: next, ids } = pasteActivityElements(target, copy);
    return ids.map((id) => next.nodes.find((n) => n.id === id)!.lane);
  };

  it('stays when pasted or duplicated where the lane is', () => {
    expect(lanesOfPasted(laned)).toEqual(['sales', 'stock']);
  });

  it('is dropped where the diagram has no lane with that id', () => {
    const other = { ...laned, lanes: [laned.lanes![1]!], nodes: [] };
    expect(lanesOfPasted(other)).toEqual([undefined, 'stock']);
    const { lanes: _, ...none } = other;
    const { diagram: next } = pasteActivityElements(none, copy);
    expect(next.nodes.some((n) => 'lane' in n)).toBe(false);
    expect(next).not.toHaveProperty('lanes');
  });
});
