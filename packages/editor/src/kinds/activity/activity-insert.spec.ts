// Inserting a node into a flow.
import { overlaps } from '@gravionlabs/cartouche-format';
import { layoutActivityDiagram, parseActivityDiagram } from '@gravionlabs/cartouche-uml';
import { insertNode } from './activity-changes';

const diagram = (lanes: readonly [string, string], positioned = false) =>
  parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
lanes:
  - { id: sales, name: Sales }
  - { id: stock, name: Stock }
nodes:
  - { id: check, name: Check, lane: ${lanes[0]}${positioned ? ', position: { x: 40, y: 60 }' : ''} }
  - { id: ship, name: Ship, lane: ${lanes[1]}${positioned ? ', position: { x: 40, y: 360 }' : ''} }
flows:
  - { id: go, from: check, to: ship, guard: ok }
`);

const at = { x: 100, y: 220 };

describe('insertNode of an activity diagram', () => {
  it('leads the flow to the new node and a new one on, keeping the id and guard of the first', () => {
    const { diagram: next, id } = insertNode(diagram(['sales', 'sales']), 'go', {
      type: 'action',
      at,
    });

    expect(next.nodes.at(-1)).toEqual({ id, type: 'action', name: 'Action', lane: 'sales' });
    expect(next.flows).toHaveLength(2);
    expect(next.flows[0]).toEqual({ id: 'go', from: 'check', to: id, guard: 'ok' });
    expect(next.flows[1]).toMatchObject({ from: id, to: 'ship' });
    expect(next.flows[1]!.guard).toBeUndefined();
  });

  it('gives it no lane when the ends are in two', () => {
    const { diagram: next } = insertNode(diagram(['sales', 'stock']), 'go', { type: 'fork', at });

    expect(next.nodes.at(-1)!.lane).toBeUndefined();
  });

  const middleOf = (r: { x: number; y: number; width: number; height: number }) => ({
    x: r.x + r.width / 2,
    y: r.y + r.height / 2,
  });

  it('places its middle on that of the line where that is free, and moves nothing', () => {
    const before = diagram(['sales', 'sales'], true);
    const old = layoutActivityDiagram(before).elements;
    const middle = { x: middleOf(old.get('check')!).x, y: 220 };

    const { diagram: next, id } = insertNode(before, 'go', { type: 'action', at: middle });

    const now = layoutActivityDiagram(next).elements;
    expect(middleOf(now.get(id!)!)).toEqual(middle);
    for (const node of before.nodes) expect(now.get(node.id)).toEqual(old.get(node.id));
    expect(next.nodes.at(-1)!.position).toBeDefined();
  });

  it('moves it off a node in the middle of the line, which stays', () => {
    const plain = diagram(['sales', 'sales'], true);
    const before = {
      ...plain,
      nodes: [
        ...plain.nodes,
        { ...plain.nodes[0]!, id: 'audit', name: 'Audit', position: { x: 40, y: 210 } },
      ],
    };
    const old = layoutActivityDiagram(before).elements;

    const { diagram: next, id } = insertNode(before, 'go', {
      type: 'action',
      at: middleOf(old.get('audit')!),
    });

    const now = layoutActivityDiagram(next).elements;
    for (const node of before.nodes) {
      expect(now.get(node.id)).toEqual(old.get(node.id));
      expect(overlaps(now.get(id!)!, now.get(node.id)!)).toBe(false);
    }
  });

  it('changes nothing for a flow that is not there', () => {
    const before = diagram(['sales', 'sales']);

    expect(insertNode(before, 'gone', { type: 'action', at })).toEqual({ diagram: before });
  });
});
