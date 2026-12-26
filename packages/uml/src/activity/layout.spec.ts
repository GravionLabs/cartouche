import {
  type ActivityDiagram,
  activityDiagramKind,
  type ActivityNode,
  drawActivityFlows,
  layoutActivityDiagram,
  parseActivityDiagram,
} from '@gravionlabs/cartouche-uml';
import { DIRECTIONS, isHorizontal, type Rect } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import placed from '../../../../testdata/activity-diagram/lanes-placed.uml.yaml?raw';
import { RUNS } from '../testing-arbitraries';

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

const aDiagram = (fields: Partial<ActivityDiagram>): ActivityDiagram => ({
  ...activityDiagramKind.create('A'),
  ...fields,
});
const lanes = [
  { id: 'a', name: 'A' },
  { id: 'b', name: 'B' },
];
const action = (id: string, fields: Partial<ActivityNode> = {}): ActivityNode => ({
  id,
  type: 'action',
  name: id,
  ...fields,
});

/** Checks that every node is in its band or strip and that these follow each other. */
function expectLanesKept(diagram: ActivityDiagram): void {
  const layout = layoutActivityDiagram(diagram);
  const rows = isHorizontal(diagram.direction ?? 'top-bottom');
  const bands = layout.lanes!;
  expect(bands.map(({ id }) => id)).toEqual(diagram.lanes!.map(({ id }) => id));
  const strips: Rect[] = [...bands, ...(layout.outside ? [layout.outside] : [])];
  strips.slice(1).forEach((strip, i) => {
    const before = strips[i]!;
    expect(rows ? strip.y : strip.x).toBe(
      rows ? before.y + before.height : before.x + before.width,
    );
    expect(rows ? [strip.x, strip.width] : [strip.y, strip.height]).toEqual(
      rows ? [before.x, before.width] : [before.y, before.height],
    );
  });
  for (const strip of strips) expect(rows ? strip.height : strip.width).toBeGreaterThan(0);

  let outside = 0;
  for (const node of diagram.nodes) {
    const band = bands.find(({ id }) => id === node.lane);
    if (!band) outside++;
    const rect = layout.elements.get(node.id)!;
    expect(inside(rect, band ?? layout.outside!)).toBe(true);
    for (const { heading } of bands) expect(overlap(rect, heading)).toBe(false);
  }
  expect(layout.outside !== undefined).toBe(outside > 0);

  // Along the flow everything is where it is without lanes.
  const without = layoutActivityDiagram({ ...diagram, lanes: undefined });
  const along = rows ? 'x' : 'y';
  for (const { id } of diagram.nodes) {
    expect(layout.elements.get(id)![along]).toBe(without.elements.get(id)![along]);
  }

  // No line and no text crosses a name.
  const { flows, names, guards } = drawActivityFlows(diagram, layout);
  const pieces = flows.flatMap(({ points }) =>
    points.slice(1).map((to, i) => {
      const from = points[i]!;
      return {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
      };
    }),
  );
  const drawn = [...pieces, ...[...names, ...guards].map(({ box }) => box)];
  for (const { heading } of bands) {
    expect(drawn.filter((box) => overlap(box, heading))).toEqual([]);
  }
}

const coordinate = fc.integer({ min: -600, max: 600 });
const text = fc.string({ minLength: 1, maxLength: 30 });
const generated: fc.Arbitrary<ActivityDiagram> = fc
  .record({
    direction: fc.constantFrom(...DIRECTIONS),
    names: fc.array(text, { minLength: 1, maxLength: 4 }),
    nodes: fc.array(
      fc.record({
        type: fc.constantFrom('action', 'initial', 'decision', 'fork'),
        name: text,
        // `lane-4` does not always exist: an unknown lane.
        lane: fc.option(fc.nat(4), { nil: undefined }),
        position: fc.option(fc.record({ x: coordinate, y: coordinate }), { nil: undefined }),
      }),
      { maxLength: 7 },
    ),
    ends: fc.array(fc.tuple(fc.nat(6), fc.nat(6)), { maxLength: 8 }),
  })
  .map(({ direction, names, nodes, ends }) =>
    aDiagram({
      direction,
      lanes: names.map((name, i) => ({ id: `lane-${i}`, name })),
      nodes: nodes.map(({ type, name, lane, position }, i) => ({
        id: `n${i}`,
        type: type as ActivityNode['type'],
        ...(type === 'action' || type === 'decision' ? { name } : {}),
        ...(lane === undefined ? {} : { lane: `lane-${lane}` }),
        ...(position ? { position } : {}),
      })),
      flows: ends.flatMap(([from, to], i) =>
        from < nodes.length && to < nodes.length
          ? [{ id: `f${i}`, from: `n${from}`, to: `n${to}`, guard: 'ok' }]
          : [],
      ),
    }),
  );

describe('layoutActivityDiagram with lanes', () => {
  it('keeps every node in its lane, in any diagram', () => {
    fc.assert(fc.property(generated, expectLanesKept), RUNS);
  });

  it('starts a band at 0, not -0, where the middle between two lanes is just below 0', () => {
    const diagram = aDiagram({
      direction: 'left-right',
      lanes: [{ id: 'a', name: 'A' }],
      nodes: [
        action('x', { lane: 'a', position: { x: 0, y: -367 } }),
        action('y', { position: { x: 0, y: 328 } }),
      ],
    });
    expectLanesKept(diagram);
    expect(layoutActivityDiagram(diagram).outside!.y).toBe(0);
  });

  it.each(DIRECTIONS)('makes bands across the flow for %s', (direction) => {
    const diagram = aDiagram({
      direction,
      lanes,
      nodes: [action('x', { lane: 'a' }), action('y', { lane: 'b' }), action('z')],
      flows: [{ id: 'f', from: 'x', to: 'y' }],
    });
    expectLanesKept(diagram);
    const [a, b] = layoutActivityDiagram(diagram).lanes!;
    const next = isHorizontal(direction) ? [b!.y, a!.y + a!.height] : [b!.x, a!.x + a!.width];
    expect(next[0]).toBe(next[1]);
    // The name is at the start of the flow.
    const start = {
      'top-bottom': a!.heading.y === a!.y,
      'bottom-top': a!.heading.y + a!.heading.height === a!.y + a!.height,
      'left-right': a!.heading.x === a!.x,
      'right-left': a!.heading.x + a!.heading.width === a!.x + a!.width,
    }[direction];
    expect(start).toBe(true);
  });

  it('gives an empty lane a band as wide as its name, also without any node', () => {
    const name = 'A lane with quite a long name';
    const empty = [...lanes, { id: 'c', name }];
    for (const nodes of [[], [action('x', { lane: 'a' })]]) {
      const bands = layoutActivityDiagram(aDiagram({ lanes: empty, nodes })).lanes!;
      expect(bands).toHaveLength(3);
      expect(bands[2]!.width).toBeGreaterThan(name.length * 5);
    }
  });

  it('keeps empty lanes before the first node without moving it', () => {
    const nodes = [action('x', { lane: 'b', position: { x: 0, y: 0 } })];
    const layout = layoutActivityDiagram(aDiagram({ lanes, nodes }));
    expect(layout.elements.get('x')).toMatchObject({ x: 0, y: 0 });
    expect(layout.lanes![0]!.x + layout.lanes![0]!.width).toBeLessThanOrEqual(0);
  });

  it('keeps given positions that keep the lanes apart and in order', () => {
    const diagram = parseActivityDiagram(placed);
    const { elements } = layoutActivityDiagram(diagram);
    for (const { id, position } of diagram.nodes) expect(elements.get(id)).toMatchObject(position!);
    // Also when they are only just apart.
    const nodes = [
      action('x', { lane: 'a', position: { x: 0, y: 0 } }),
      action('y', { lane: 'b', position: { x: 121, y: 0 } }),
    ];
    const close = layoutActivityDiagram(aDiagram({ lanes, nodes }));
    expect(close.elements.get('y')).toMatchObject({ x: 121, y: 0 });
  });

  it.each(['top-bottom', 'left-right'] as const)(
    'moves a whole lane across the flow, %s, and leaves the model as it is',
    (direction) => {
      // The lanes are the wrong way round.
      const at = (cross: number, along: number) =>
        direction === 'top-bottom' ? { x: cross, y: along } : { x: along, y: cross };
      const diagram = aDiagram({
        direction,
        lanes,
        nodes: [
          action('x', { lane: 'a', position: at(500, 0) }),
          action('y', { lane: 'b', position: at(0, 200) }),
          action('z', { lane: 'b', position: at(70, 400) }),
        ],
      });
      const before = JSON.stringify(diagram);
      const { elements } = layoutActivityDiagram(diagram);
      const [cross, along] =
        direction === 'top-bottom' ? (['x', 'y'] as const) : (['y', 'x'] as const);
      expect(elements.get('x')).toMatchObject(at(500, 0));
      expect(elements.get('y')![cross]).toBeGreaterThan(500);
      expect(elements.get('z')![cross] - elements.get('y')![cross]).toBe(70);
      expect([elements.get('y')![along], elements.get('z')![along]]).toEqual([200, 400]);
      expect(JSON.stringify(diagram)).toBe(before);
      expectLanesKept(diagram);
    },
  );

  it('gives no bands without lanes', () => {
    const layout = layoutActivityDiagram(aDiagram({ nodes: [action('x')] }));
    expect(Object.keys(layout)).toEqual(['bounds', 'elements', 'routes']);
  });
});
