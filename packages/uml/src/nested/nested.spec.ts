import { type Link, overlaps } from '@gravionlabs/cartouche-drawing';
import { type Rect, ancestorsOf, nestingOf, type Placeable } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { layoutNested } from '@gravionlabs/cartouche-drawing';
import { drawNestedLines, linkLabels } from '@gravionlabs/cartouche-drawing';

// Packages, components in them and interfaces as circles, which no diagram here has.
interface Part extends Placeable {
  readonly circle?: boolean;
}

const PADDING = 30;
const HEADING = 24;

const parts: readonly Part[] = [
  { id: 'system' },
  { id: 'package', parent: 'system' },
  { id: 'component', parent: 'package' },
  { id: 'port', parent: 'component', circle: true },
  { id: 'interface', circle: true },
  // A circle of parents, and one that lies in it.
  { id: 'a', parent: 'b' },
  { id: 'b', parent: 'a' },
  { id: 'c', parent: 'a' },
];
const links: readonly Link[] = [
  { id: 'uses', from: 'component', to: 'interface' },
  { id: 'holds', from: 'system', to: 'port' },
  { id: 'self', from: 'component', to: 'component' },
  { id: 'lost', from: 'component', to: 'nowhere' },
];
const labelOf = ({ id }: Link) => (id === 'lost' ? '' : id);

function drawn(elements: readonly Part[]) {
  const layout = layoutNested({
    elements,
    links,
    sizeOf: ({ circle }, holds) =>
      circle && !holds ? { width: 20, height: 20 } : { width: 100, height: holds ? HEADING : 60 },
    labelOf,
    padding: PADDING,
  });
  const lines = drawNestedLines({
    elements,
    links,
    rects: layout.elements,
    routes: layout.routes,
    isDot: ({ circle }) => circle === true,
    headingOf: () => HEADING,
    labelOf,
    ends: { start: 8, end: 16 },
  });
  return { layout, ...lines };
}

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x + PADDING &&
  inner.y >= outer.y + HEADING + PADDING &&
  inner.x + inner.width <= outer.x + outer.width - PADDING &&
  inner.y + inner.height <= outer.y + outer.height - PADDING;

describe('nesting', () => {
  it('knows what lies in what, three deep, and leaves a circle of parents open', () => {
    const nesting = nestingOf(parts);
    expect(ancestorsOf(nesting, 'port')).toEqual(['component', 'package', 'system']);
    expect(ancestorsOf(nesting, 'c')).toEqual(['a']);
    expect(nesting.roots.map(({ id }) => id)).toEqual(['system', 'interface', 'a', 'b']);
  });
});

describe('layout and lines of nested elements', () => {
  const { layout, lines, labels } = drawn(parts);
  const rect = (id: string) => layout.elements.get(id)!;

  it('places each element inside the one that holds it', () => {
    for (const [inner, outer] of [
      ['package', 'system'],
      ['component', 'package'],
      ['port', 'component'],
      ['c', 'a'],
    ] as const) {
      expect(inside(rect(inner), rect(outer))).toBe(true);
    }
    expect(overlaps(rect('a'), rect('b'))).toBe(false);
  });

  it('keeps a given position and encloses it', () => {
    const moved = drawn(
      parts.map((part) => (part.id === 'port' ? { ...part, position: { x: 500, y: 700 } } : part)),
    ).layout;
    expect(moved.elements.get('port')).toEqual({ x: 500, y: 700, width: 20, height: 20 });
    expect(inside(moved.elements.get('port')!, moved.elements.get('system')!)).toBe(true);
  });

  it('draws each link between known elements at right angles, with its label', () => {
    expect(lines.map(({ link }) => link.id)).toEqual(['uses', 'holds', 'self']);
    for (const { points } of lines) {
      points.slice(1).forEach((point, i) => {
        expect(point.x === points[i]!.x || point.y === points[i]!.y).toBe(true);
      });
    }
    expect(labels.map(({ linkId }) => linkId)).toEqual(['uses', 'holds', 'self']);
    for (const { box } of labels) expect(overlaps(box, rect('interface'))).toBe(false);
  });

  it('ends a line on the middle of a side of a circle', () => {
    const { x, y, width, height } = rect('interface');
    const end = lines[0]!.points.at(-1)!;
    expect([
      [x + width / 2, y],
      [x + width / 2, y + height],
      [x, y + height / 2],
      [x + width, y + height / 2],
    ]).toContainEqual([end.x, end.y]);
  });
});

describe('linkLabels', () => {
  it('keeps a label off a right border that is wider than a line', () => {
    const elements: Part[] = [{ id: 'holder' }, { id: 'inside', parent: 'holder' }];
    const rects = new Map<string, Rect>([
      ['holder', { x: 0, y: 0, width: 200, height: 300 }],
      ['inside', { x: 20, y: 50, width: 40, height: 40 }],
    ]);
    // Upright, so close to the right border that its label on the line reaches 10 into it.
    const line = [
      { x: 185, y: 120 },
      { x: 185, y: 260 },
    ];
    const rightOf = (rightBorderOf?: () => number) => {
      const [label] = linkLabels(
        [{ link: { id: 'l', from: 'inside', to: 'inside' }, points: line }],
        () => 'ab',
        {
          elements,
          rects,
          nesting: nestingOf(elements),
          isDot: () => false,
          headingOf: () => HEADING,
          rightBorderOf,
        },
      );
      return label!.box.x + label!.box.width;
    };
    expect(rightOf()).toBeGreaterThan(190);
    expect(rightOf(() => 20)).toBeLessThanOrEqual(180);
  });
});
