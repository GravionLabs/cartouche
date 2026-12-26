// @vitest-environment jsdom
import {
  type ActivityDiagram,
  activityDiagramKind,
  type ActivityFlow,
  type ActivityNode,
  drawActivityFlows,
  layoutActivityDiagram,
  parseActivityDiagram,
  renderActivityDiagramSvg,
} from '@gravionlabs/cartouche-uml';
import { describe, expect, it } from 'vitest';
import lanesLeftRight from '../../../../testdata/activity-diagram/lanes-left-right.uml.yaml?raw';
import lanesPlaced from '../../../../testdata/activity-diagram/lanes-placed.uml.yaml?raw';
import lanes from '../../../../testdata/activity-diagram/lanes.uml.yaml?raw';
import order from '../../../../testdata/activity-diagram/order.uml.yaml?raw';
import placed from '../../../../testdata/activity-diagram/placed.uml.yaml?raw';
import review from '../../../../testdata/activity-diagram/review.uml.yaml?raw';

// The package has no DOM types; this is what the tests read of the one of jsdom.
interface Element {
  readonly id: string;
  readonly textContent: string | null;
}
declare const DOMParser: new () => {
  parseFromString(
    text: string,
    type: 'image/svg+xml',
  ): {
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Element>;
  };
};

const read = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const textsIn = (svg: string) =>
  [...read(svg).querySelectorAll('text')].map((text) => text.textContent);

const node = (id: string, fields: Partial<ActivityNode> = {}): ActivityNode => ({
  id,
  type: 'action',
  ...(fields.type && fields.type !== 'action' ? {} : { name: id }),
  ...fields,
});
const flow = (from: string, to: string, fields: Partial<ActivityFlow> = {}): ActivityFlow => ({
  id: `${from}-${to}`,
  from,
  to,
  ...fields,
});
const aDiagram = (fields: Partial<ActivityDiagram>): ActivityDiagram => ({
  ...activityDiagramKind.create('A'),
  ...fields,
});

type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether a point is on the outline of the shape of a node, not only on the box around it. */
function onShape(point: Point, { type }: ActivityNode, { x, y, width, height }: Box): boolean {
  const dx = point.x - (x + width / 2);
  const dy = point.y - (y + height / 2);
  if (type === 'decision') return Math.abs(dx) / (width / 2) + Math.abs(dy) / (height / 2) === 1;
  if (type === 'initial' || type === 'final') return Math.hypot(dx, dy) === width / 2;
  const onX = (dx === -width / 2 || dx === width / 2) && Math.abs(dy) <= height / 2;
  const onY = (dy === -height / 2 || dy === height / 2) && Math.abs(dx) <= width / 2;
  return onX || onY;
}

describe.each(
  Object.entries({
    order,
    placed,
    review,
    lanes,
    'lanes-left-right': lanesLeftRight,
    'lanes-placed': lanesPlaced,
  }),
)('the sample %s', (name, text) => {
  const diagram = parseActivityDiagram(text);
  const layout = layoutActivityDiagram(diagram);
  const rect = (id: string) => layout.elements.get(id)!;
  const drawing = drawActivityFlows(diagram, layout);

  it.each(['light', 'dark'] as const)('is drawn in %s as stored', async (theme) => {
    const svg = renderActivityDiagramSvg(diagram, { theme });
    expect(read(svg).querySelector('parsererror')).toBeNull();
    await expect(svg).toMatchFileSnapshot(
      `../../../../testdata/activity-diagram/${name}.${theme}.svg`,
    );
  });

  it('keeps given positions, and no node lies on another', () => {
    const moved = diagram.nodes.filter(
      (n) => n.position && (rect(n.id).x !== n.position.x || rect(n.id).y !== n.position.y),
    );
    const over = diagram.nodes.flatMap((a, i) =>
      diagram.nodes.slice(i + 1).filter((b) => overlap(rect(a.id), rect(b.id))),
    );
    expect([moved, over]).toEqual([[], []]);
  });

  it('draws every flow from shape to shape, clear of the other nodes', () => {
    expect(drawing.flows).toHaveLength(diagram.flows.length);
    const byId = new Map(diagram.nodes.map((n) => [n.id, n]));
    const off = drawing.flows.filter(
      ({ flow: f, points }) =>
        !onShape(points[0]!, byId.get(f.from)!, rect(f.from)) ||
        !onShape(points.at(-1)!, byId.get(f.to)!, rect(f.to)),
    );
    const crossed = drawing.flows.flatMap(({ flow: f, points }) =>
      diagram.nodes
        .filter((n) =>
          points.slice(1).some((to, i) => {
            const from = points[i]!;
            return overlap(rect(n.id), {
              x: Math.min(from.x, to.x),
              y: Math.min(from.y, to.y),
              width: Math.abs(to.x - from.x),
              height: Math.abs(to.y - from.y),
            });
          }),
        )
        .map((n) => `${f.id} across ${n.id}`),
    );
    expect([off.map(({ flow: f }) => f.id), crossed]).toEqual([[], []]);
  });

  it('keeps names and guards off the nodes and each other', () => {
    const texts = [...drawing.names, ...drawing.guards];
    const over = texts.flatMap((label, i) =>
      [...diagram.nodes.map((n) => rect(n.id)), ...texts.slice(i + 1).map(({ box }) => box)]
        .filter((other) => overlap(label.box, other))
        .map(() => label.elementId),
    );
    expect(over).toEqual([]);
  });
});

describe('layoutActivityDiagram', () => {
  const chain = ['a', 'b', 'c'].map((id) => node(id));
  const forward = [flow('a', 'b'), flow('b', 'c')];

  it('places nodes in the direction and spacing of the diagram', () => {
    const at = (fields: Partial<ActivityDiagram>) => {
      const { elements } = layoutActivityDiagram(
        aDiagram({ nodes: chain, flows: forward, ...fields }),
      );
      return [elements.get('a')!, elements.get('b')!] as const;
    };
    const [a, b] = at({});
    expect(b.y).toBeGreaterThan(a.y + a.height);
    const [left, right] = at({ direction: 'left-right' });
    expect(right.x).toBeGreaterThan(left.x + left.width);
    const [low, high] = at({ direction: 'bottom-top' });
    expect(high.y).toBeLessThan(low.y);
    const [c, d] = at({ spacing: 'spacious' });
    expect(d.y - c.y).toBeGreaterThan(b.y - a.y);
  });

  it('keeps the order of the others when a flow leads back', () => {
    // Listed last to first, so that the order of the list does not give the order away.
    const nodes = [...chain, node('s', { type: 'initial' })].reverse();
    const flows = [flow('c', 'a'), flow('s', 'a'), ...forward];
    const { elements } = layoutActivityDiagram(aDiagram({ nodes, flows }));
    const ys = ['s', 'a', 'b', 'c'].map((id) => elements.get(id)!.y);
    expect(ys).toEqual([...ys].sort((x, y) => x - y));
    expect(new Set(ys).size).toBe(4);
  });

  /** The ids from the top down; each has to have a height of its own. */
  const downwards = (ids: readonly string[], diagram: ActivityDiagram) => {
    const { elements } = layoutActivityDiagram(diagram);
    expect(new Set(ids.map((id) => elements.get(id)!.y)).size).toBe(ids.length);
    return [...ids].sort((a, b) => elements.get(a)!.y - elements.get(b)!.y);
  };
  const placedStart = node('s', { type: 'initial', position: { x: 0, y: 0 } });

  it.each([
    ['c', 'b', 'a'],
    ['b', 'c', 'a'],
    ['1', '3', '2'],
  ])('keeps the order behind a placed start, listed %s, %s, %s', (...listed) => {
    // The ids in the order of the list; the flow goes from the last to the first of them.
    const [third, second, first] = listed as [string, string, string];
    const nodes = [placedStart, ...listed.map((id) => node(id))];
    const flows = [flow('s', first), flow(first, second), flow(second, third), flow(third, first)];
    expect(downwards(listed, aDiagram({ nodes, flows }))).toEqual([first, second, third]);
  });

  it.each([placedStart, node('s', { type: 'initial' })])(
    'enters a loop from the start, not from another way in (%o)',
    (start) => {
      const nodes = [node('x'), ...[...chain].reverse(), start];
      const flows = [flow('x', 'c'), flow('s', 'a'), ...forward, flow('c', 'a')];
      expect(downwards(['a', 'b', 'c'], aDiagram({ nodes, flows }))).toEqual(['a', 'b', 'c']);
    },
  );

  it('keeps the order of the example when its start is placed and its list differs', () => {
    const { nodes, ...rest } = parseActivityDiagram(order);
    const ask = nodes.find(({ id }) => id === 'ask')!;
    const others = nodes.filter((n) => n !== ask);
    const at = others.findIndex(({ id }) => id === 'check');
    const listed = [...others.slice(0, at), ask, ...others.slice(at)];
    const ids = ['check', 'complete', 'ask'];
    expect(downwards(ids, { ...rest, nodes: listed })).toEqual(ids);
  });

  it('puts nodes without a position beside the given ones', () => {
    const nodes = [node('a', { position: { x: 5, y: 7 } }), node('b')];
    const { elements } = layoutActivityDiagram(aDiagram({ nodes }));
    expect(elements.get('a')).toMatchObject({ x: 5, y: 7 });
    expect(elements.get('b')!.x).toBeGreaterThan(5 + elements.get('a')!.width);
  });

  it.each([
    ['top-bottom', 'width', 'height'],
    ['left-right', 'height', 'width'],
  ] as const)('lays a bar across %s, long enough for its flows', (direction, long, thin) => {
    const targets = ['a', 'b', 'c', 'd', 'e'];
    const nodes = [node('f', { type: 'fork' }), ...targets.map((id) => node(id))];
    const bar = (flows: ActivityFlow[]) =>
      layoutActivityDiagram(aDiagram({ direction, nodes, flows })).elements.get('f')!;
    const few = bar([flow('f', 'a')]);
    const many = bar(targets.map((id) => flow('f', id)));
    expect(few[long]).toBeGreaterThan(few[thin]);
    expect(many[long]).toBeGreaterThan(few[long]);
  });
});

describe('drawActivityFlows', () => {
  const draw = (diagram: ActivityDiagram) =>
    drawActivityFlows(diagram, layoutActivityDiagram(diagram));

  it('spreads the flows of a bar along it', () => {
    const nodes = [node('f', { type: 'fork' }), node('a'), node('b'), node('c')];
    const flows = ['a', 'b', 'c'].map((id) => flow('f', id));
    const starts = draw(aDiagram({ nodes, flows })).flows.map(({ points }) => points[0]!.x);
    expect(new Set(starts).size).toBe(3);
  });

  it('takes different tips for the flows of a diamond', () => {
    const nodes = [node('s'), node('d', { type: 'decision' }), node('a'), node('b')];
    const flows = [flow('s', 'd'), flow('d', 'a'), flow('d', 'b')];
    const [into, ...out] = draw(aDiagram({ nodes, flows })).flows;
    const tips = [into!.points.at(-1)!, ...out.map(({ points }) => points[0]!)];
    expect(new Set(tips.map(({ x, y }) => `${x} ${y}`)).size).toBe(3);
  });

  it('draws parallel flows apart and a flow of a node to itself', () => {
    const nodes = [node('a'), node('b'), node('d', { type: 'decision' })];
    const flows = [
      flow('a', 'b', { id: 'one' }),
      flow('a', 'b', { id: 'two' }),
      flow('a', 'a'),
      flow('d', 'd'),
    ];
    const [one, two, ...own] = draw(aDiagram({ nodes, flows })).flows;
    expect(one!.points).not.toEqual(two!.points);
    for (const { points } of own) expect(points).toHaveLength(5);
  });

  it('goes around what is between the ends of a flow that leads back', () => {
    const nodes = [
      node('a', { position: { x: 0, y: 0 } }),
      node('wide', { name: 'x'.repeat(40), position: { x: -100, y: 100 } }),
      node('c', { position: { x: 0, y: 200 } }),
    ];
    const flows = [flow('a', 'wide'), flow('wide', 'c'), flow('c', 'a')];
    const diagram = aDiagram({ nodes, flows });
    const wide = layoutActivityDiagram(diagram).elements.get('wide')!;
    const back = draw(diagram).flows[2]!.points;
    const through = back.slice(1).filter((to, i) => {
      const from = back[i]!;
      return overlap(wide, {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      });
    });
    expect(through).toEqual([]);
  });
});

describe('renderActivityDiagramSvg', () => {
  const diagram = parseActivityDiagram(order);

  it('draws the shapes, the names and the guards', () => {
    const svg = renderActivityDiagramSvg(diagram);
    expect(textsIn(svg)).toEqual(
      expect.arrayContaining(['Check order', 'Complete?', '[data is missing]', '[else]']),
    );
    // A dot, and a ring around a dot.
    expect(svg.match(/<circle /g)).toHaveLength(3);
    expect(svg.match(/marker-end=/g)).toHaveLength(diagram.flows.length);
  });

  it('says in the text alternative what follows on what, with the guards', () => {
    const svg = activityDiagramKind.svg(diagram, {});
    expect(read(svg).querySelector('desc')?.textContent).toBe(
      '4 actions and 10 flows. After the start: Check order. After Check order: Complete?. ' +
        'After Complete?: Ask for the missing data [data is missing] and the fork [else]. ' +
        'After Ask for the missing data: Check order. After the fork: Pack goods and Send invoice. ' +
        'After Pack goods: the join. After Send invoice: the join. After the join: the end.',
    );
  });

  it('numbers nodes without a name that are alike', () => {
    const nodes = [node('d', { type: 'decision' }), node('e', { type: 'decision' })];
    const svg = renderActivityDiagramSvg(aDiagram({ nodes, flows: [flow('d', 'e')] }));
    expect(svg).toContain('After decision 1: decision 2.');
  });

  it('puts every id behind the prefix', () => {
    const svg = renderActivityDiagramSvg(diagram, { theme: 'dark', idPrefix: 'one-' });
    const ids = [...read(svg).querySelectorAll('[id]')].map((element) => element.id);
    expect(ids).toEqual(['one-title', 'one-desc', 'one-activity-arrow']);
    expect(svg).toContain('marker-end="url(#one-activity-arrow)"');
  });

  it('leaves out a flow to an unknown node, escapes text and draws an empty one', () => {
    const known = aDiagram({ nodes: [node('a', { name: `<script>&"'` })] });
    const svg = renderActivityDiagramSvg({ ...known, flows: [flow('a', 'gone')] });
    expect(svg).toBe(renderActivityDiagramSvg(known));
    expect(svg).not.toContain('<script>');
    expect(renderActivityDiagramSvg(activityDiagramKind.create('A'))).toContain(
      'An empty activity diagram.',
    );
  });

  it('draws the lanes behind nodes and flows, and no border for the strip outside', () => {
    const svg = renderActivityDiagramSvg(parseActivityDiagram(lanes));
    expect(textsIn(svg).slice(0, 3)).toEqual(['Sales', 'Accounting and controlling', 'Warehouse']);
    expect(svg.indexOf('Warehouse</text>')).toBeLessThan(svg.indexOf('marker-end='));
    expect(svg.match(/<rect [^>]*fill="none"/g)).toHaveLength(3);
  });

  it('names in the text alternative the lane of each node', () => {
    const svg = renderActivityDiagramSvg(parseActivityDiagram(lanes));
    expect(read(svg).querySelector('desc')?.textContent).toContain(
      'In the lane Sales: the start, Check order and In stock?. ' +
        'In the lane Accounting and controlling: nothing. ' +
        'In the lane Warehouse: Pack goods and the end. Outside all lanes: Notify customer.',
    );
  });
});
