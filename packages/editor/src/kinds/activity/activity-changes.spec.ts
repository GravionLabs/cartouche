import { overlaps, type Rect } from '@gravionlabs/cartouche-format';
import {
  type ActivityDiagram,
  layoutActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { addNextNode, addNodeAfter, type NextNode } from './activity-changes';

const PLAIN = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
nodes:
  - { id: check, name: Check, position: { x: 0, y: 0 } }
  - { id: ship, name: Ship, position: { x: 0, y: 200 } }
  - { id: free, name: Free }
  - { id: done, type: final, position: { x: 48, y: 400 } }
flows:
  - { id: go, from: check, to: ship }
`);

const laned = (direction = 'top-bottom', stock = 'Stock of the whole company') =>
  parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
direction: ${direction}
lanes:
  - { id: sales, name: Sales }
  - { id: stock, name: ${stock} }
  - { id: money, name: Money }
nodes:
  - { id: take, name: Take order, lane: sales }
  - { id: pay, name: Pay, lane: money }
  - { id: note, name: Note }
flows:
  - { id: one, from: take, to: pay }
`);

const rects = (diagram: ActivityDiagram) => layoutActivityDiagram(diagram).elements;
const band = (diagram: ActivityDiagram, id: string) =>
  layoutActivityDiagram(diagram).lanes!.find((lane) => lane.id === id)!;
const middle = ({ x, y, width, height }: Rect) => ({ x: x + width / 2, y: y + height / 2 });

/** The new node with where it is drawn, and the nodes there were with where they are drawn now. */
function add(diagram: ActivityDiagram, next: Omit<NextNode, 'type'> & Partial<NextNode>) {
  const result = addNextNode(diagram, { type: 'action', ...next });
  const now = rects(result.diagram);
  const places = (of: ReadonlyMap<string, Rect>) =>
    diagram.nodes.map(({ id }) => [id, of.get(id)!.x, of.get(id)!.y]);
  return {
    ...result,
    node: result.diagram.nodes.find(({ id }) => id === result.id)!,
    rect: now.get(result.id!)!,
    others: places(now),
    before: places(rects(diagram)),
    covers: diagram.nodes.filter(({ id }) => overlaps(now.get(id)!, now.get(result.id!)!)),
  };
}

describe('addNextNode', () => {
  it('adds the node with its middle where the flow was let go, and the flow to it', () => {
    const { diagram, node, others, before } = add(PLAIN, {
      sourceId: 'check',
      type: 'decision',
      at: { x: 516, y: 116 },
    });

    expect(node).toEqual({ id: 'decision', type: 'decision', position: { x: 500, y: 100 } });
    expect(diagram.flows.at(-1)).toMatchObject({ from: 'check', to: 'decision' });
    expect(diagram.flows).toHaveLength(2);
    expect(others).toEqual(before);
  });

  it('puts the top left corner on the nearest dot with a gap', () => {
    const { node } = add(PLAIN, {
      sourceId: 'check',
      type: 'decision',
      at: { x: 523, y: 109 },
      gap: 20,
    });

    expect(node.position).toEqual({ x: 510, y: 90 });
  });

  it.each([10, 20, 40])('covers no node, and stays on the grid with a gap of %s', (gap) => {
    for (const covered of ['check', 'ship', 'free', 'done']) {
      const at = middle(rects(PLAIN).get(covered)!);
      const { node, covers, others, before } = add(PLAIN, { sourceId: 'check', at, gap });

      expect(covers).toEqual([]);
      expect(others).toEqual(before);
      expect([node.position!.x % gap, node.position!.y % gap].map(Math.abs)).toEqual([
        gap / 2,
        gap / 2,
      ]);
    }
  });

  it('covers no node without a grid', () => {
    const { covers, node } = add(PLAIN, { sourceId: 'check', at: { x: 60, y: 210 } });

    expect(covers).toEqual([]);
    expect(node.position).not.toEqual({ x: 0, y: 191 });
  });

  it('gives a second action a name of its own', () => {
    const first = add(PLAIN, { sourceId: 'check', at: { x: 600, y: 0 } });
    const second = add(first.diagram, { sourceId: first.id!, at: { x: 600, y: 200 } });

    expect([first.node.name, second.node.name]).toEqual(['Action', 'Action2']);
  });

  it.each([
    ['an end', 'done'],
    ['a node that is gone', 'gone'],
  ])('changes nothing for a flow from %s', (_, sourceId) => {
    expect(addNextNode(PLAIN, { sourceId, type: 'action', at: { x: 600, y: 0 } })).toEqual({
      diagram: PLAIN,
    });
  });

  describe('with lanes', () => {
    it.each(['top-bottom', 'bottom-top', 'left-right', 'right-left'])(
      'takes the lane under the pointer and moves no other node, for %s',
      (direction) => {
        const diagram = laned(direction);
        for (const lane of ['sales', 'stock', 'money']) {
          const { x, y, width, height } = band(diagram, lane);
          for (const share of [0.02, 0.3, 0.5, 0.98]) {
            for (const type of ['action', 'decision', 'final'] as const) {
              const at = { x: x + width * share, y: y + height * share };
              const { node, covers, others, before } = add(diagram, {
                sourceId: 'take',
                type,
                at,
                gap: 10,
              });

              expect(node.lane).toBe(lane);
              expect(covers).toEqual([]);
              expect(others).toEqual(before);
            }
          }
        }
      },
    );

    it('makes room in a lane that is too narrow for the node', () => {
      const diagram = laned('top-bottom', 'Stock');
      const { node, covers } = add(diagram, {
        sourceId: 'take',
        at: middle(band(diagram, 'stock')),
      });

      expect(node.lane).toBe('stock');
      expect(covers).toEqual([]);
    });

    it.each(['beside the lanes', 'in the strip'])('gives no lane %s', (where) => {
      const diagram = laned();
      const { outside, lanes } = layoutActivityDiagram(diagram);
      const at = where === 'in the strip' ? middle(outside!) : { x: lanes![0]!.x - 300, y: 0 };
      const { node, others, before, covers } = add(diagram, { sourceId: 'take', at });

      expect(node).not.toHaveProperty('lane');
      expect(others).toEqual(before);
      expect(covers).toEqual([]);
    });
  });
});

describe('the next node of an activity diagram', () => {
  it('stores no position while no node has one, and keeps the lane', () => {
    const free = parseActivityDiagram(`kind: activity-diagram
version: 1
name: Order
lanes:
  - { id: sales, name: Sales }
  - { id: stock, name: Stock }
nodes:
  - { id: take, name: Take, lane: stock }
`);

    const { diagram, id } = addNodeAfter(free, 'take');

    expect(diagram.nodes.filter((n) => n.position)).toEqual([]);
    expect(diagram.nodes.at(-1)).toMatchObject({ id, type: 'action', lane: 'stock' });
    expect(diagram.flows).toMatchObject([{ from: 'take', to: id }]);
  });

  it.each(['top-bottom', 'bottom-top', 'left-right', 'right-left'])(
    'lies ahead in its lane of a diagram that runs %s, and nothing else moves',
    (direction) => {
      const laid = laned(direction);
      const before = rects(laid);
      // With a position of its own the diagram is arranged.
      const arranged = {
        ...laid,
        nodes: laid.nodes.map((n) => ({
          ...n,
          position: { x: before.get(n.id)!.x, y: before.get(n.id)!.y },
        })),
      };

      const { diagram, id } = addNodeAfter(arranged, 'take');

      expect(diagram.nodes.at(-1)!.lane).toBe('sales');
      const now = rects(diagram);
      for (const node of arranged.nodes) {
        expect(now.get(node.id)).toMatchObject(node.position);
      }
      const [from, to] = [now.get('take')!, now.get(id!)!];
      const ahead = {
        'top-bottom': to.y - (from.y + from.height),
        'bottom-top': from.y - (to.y + to.height),
        'left-right': to.x - (from.x + from.width),
        'right-left': from.x - (to.x + to.width),
      }[direction]!;
      expect(ahead).toBeGreaterThan(0);
    },
  );

  it('goes where there is room when something is ahead', () => {
    const { diagram, id } = addNodeAfter(PLAIN, 'check');

    const now = rects(diagram);
    for (const node of PLAIN.nodes) {
      expect(overlaps(now.get(node.id)!, now.get(id!)!)).toBe(false);
    }
    expect(now.get('ship')).toEqual(rects(PLAIN).get('ship'));
  });

  it('draws no flow from an end, and adds nothing after no node', () => {
    const { diagram, id } = addNodeAfter(PLAIN, 'done', 'decision');

    expect(diagram.nodes.find((n) => n.id === id)!.type).toBe('decision');
    expect(diagram.flows).toEqual(PLAIN.flows);
    expect(addNodeAfter(PLAIN, 'gone')).toEqual({ diagram: PLAIN });
  });
});
