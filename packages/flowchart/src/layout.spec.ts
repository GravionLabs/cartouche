import {
  type Flowchart,
  flowchartKind,
  flowchartLabel,
  flowchartSize,
  FLOWCHART_PADDING,
  type FlowchartNode,
  layoutFlowchart,
  parseFlowchart,
} from '@gravionlabs/cartouche-flowchart';
import { DIRECTIONS, type Rect, SPACINGS } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import placed from '../../../testdata/flowchart/placed.flow.yaml?raw';
import shapes from '../../../testdata/flowchart/shapes.flow.yaml?raw';
import { collisions } from './testing-collisions';

const node = (id: string, fields: Partial<FlowchartNode> = {}): FlowchartNode => ({
  id,
  type: 'node',
  text: id,
  ...fields,
});
const aFlowchart = (fields: Partial<Flowchart>): Flowchart => ({
  ...flowchartKind.create('A'),
  ...fields,
});
const onBorder = ({ x, y }: { x: number; y: number }, r: Rect) =>
  ((x === r.x || x === r.x + r.width) && y >= r.y && y <= r.y + r.height) ||
  ((y === r.y || y === r.y + r.height) && x >= r.x && x <= r.x + r.width);

describe('flowchartSize', () => {
  const long = 'A very long text of a node that needs room';

  it.each([
    'process',
    'decision',
    'terminator',
    'input-output',
    'database',
    'subprocess',
    'circle',
  ] as const)('grows with the text and the number of its lines, %s', (shape) => {
    const of = (text: string) =>
      flowchartSize(node('a', { text, ...(shape === 'process' ? {} : { shape }) }));
    expect(of(long).width).toBeGreaterThan(of('a').width);
    expect(of('a\nb\nc\nd\ne').height).toBeGreaterThan(of('a').height);
  });

  it('gives a diamond room for the text inside its sides', () => {
    const { width, height } = flowchartSize(node('a', { shape: 'decision', text: long }));
    const text = { width: long.length * 8, height: 18 };
    expect(text.width / width + text.height / height).toBeLessThan(1);
  });

  it('takes the heading of a group that holds others, and room below for an empty one', () => {
    const group = node('g', { type: 'group' });
    expect(flowchartSize(group).height).toBeGreaterThan(flowchartSize(group, true).height);
  });
});

describe('layoutFlowchart', () => {
  it.each([
    ['top-bottom', 'y', 1],
    ['bottom-top', 'y', -1],
    ['left-right', 'x', 1],
    ['right-left', 'x', -1],
  ] as const)('places nodes in the direction %s', (direction, axis, sign) => {
    const { elements } = layoutFlowchart(
      aFlowchart({
        direction,
        nodes: [node('a'), node('b')],
        lines: [{ id: 'l', from: 'a', to: 'b' }],
      }),
    );
    expect(sign * elements.get('a')![axis]).toBeLessThan(sign * elements.get('b')![axis]);
  });

  it('puts a group around what lies in it, and ends a line at its border', () => {
    const { elements, routes, frames } = layoutFlowchart(
      aFlowchart({
        nodes: [node('a'), node('g', { type: 'group' }), node('b', { parent: 'g' })],
        lines: [{ id: 'l', from: 'a', to: 'g' }],
      }),
    );
    const group = elements.get('g')!;
    const inner = elements.get('b')!;
    expect(inner.x - group.x).toBeGreaterThanOrEqual(FLOWCHART_PADDING);
    expect(group.y + group.height - (inner.y + inner.height)).toBe(FLOWCHART_PADDING);
    expect(onBorder(routes.get('l')!.at(-1)!, group)).toBe(true);
    expect([...frames]).toEqual(['g']);
  });

  it('frames a node that others lie in', () => {
    const { frames } = layoutFlowchart(
      aFlowchart({ nodes: [node('a'), node('b', { parent: 'a' })] }),
    );
    expect([...frames]).toEqual(['a']);
  });

  it('draws a line of a node to itself as a loop, and none to an unknown node', () => {
    const { elements, routes } = layoutFlowchart(
      aFlowchart({
        nodes: [node('a')],
        lines: [
          { id: 'self', from: 'a', to: 'a' },
          { id: 'lost', from: 'a', to: 'x' },
        ],
      }),
    );
    const card = elements.get('a')!;
    expect(routes.get('self')).toHaveLength(5);
    expect(Math.max(...routes.get('self')!.map(({ x }) => x))).toBeGreaterThan(card.x + card.width);
    expect(routes.has('lost')).toBe(false);
  });

  it.each(DIRECTIONS)('keeps a loop back clear of the nodes it passes, %s', (direction) => {
    const flowchart = aFlowchart({
      direction,
      nodes: [node('a'), node('b'), node('c')],
      lines: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
        { id: 'ca', from: 'c', to: 'a' },
      ],
    });
    const { elements, routes } = layoutFlowchart(flowchart);
    const b = elements.get('b')!;
    const through = routes
      .get('ca')!
      .slice(1)
      .filter((to, i) => {
        const from = routes.get('ca')![i]!;
        return (
          Math.min(from.x, to.x) < b.x + b.width &&
          Math.max(from.x, to.x) > b.x &&
          Math.min(from.y, to.y) < b.y + b.height &&
          Math.max(from.y, to.y) > b.y
        );
      });
    expect(through).toEqual([]);
    expect(collisions(flowchart)).toEqual([]);
  });

  it('ends lines on the outline of a shape that does not fill its box', () => {
    const { elements, routes } = layoutFlowchart(
      aFlowchart({
        nodes: [node('a'), node('b', { shape: 'decision', position: { x: 40, y: 200 } })],
        lines: [{ id: 'l', from: 'a', to: 'b' }],
      }),
    );
    const { x, y, width, height } = elements.get('b')!;
    const end = routes.get('l')!.at(-1)!;
    const out =
      Math.abs(end.x - x - width / 2) / (width / 2) +
      Math.abs(end.y - y - height / 2) / (height / 2);
    expect(out).toBeCloseTo(1, 5);
  });

  it('keeps given positions', () => {
    const flowchart = parseFlowchart(placed);
    const { elements } = layoutFlowchart(flowchart);
    const moved = flowchart.nodes.filter(
      ({ id, position }) =>
        position && (elements.get(id)!.x !== position.x || elements.get(id)!.y !== position.y),
    );
    expect(moved).toEqual([]);
  });

  it('gives the same layout for the same flowchart', () => {
    expect(layoutFlowchart(parseFlowchart(shapes))).toEqual(
      layoutFlowchart(parseFlowchart(shapes)),
    );
  });

  it.each(
    DIRECTIONS.flatMap((direction) => SPACINGS.map((spacing) => [direction, spacing] as const)),
  )('lets nothing overlap in the sample, %s, %s', (direction, spacing) => {
    expect(collisions({ ...parseFlowchart(shapes), direction, spacing })).toEqual([]);
  });

  it('labels only the lines with a text', () => {
    const flowchart = parseFlowchart(shapes);
    expect(layoutFlowchart(flowchart).labels.map(({ linkId }) => linkId)).toEqual(
      flowchart.lines.filter(flowchartLabel).map(({ id }) => id),
    );
  });
});
