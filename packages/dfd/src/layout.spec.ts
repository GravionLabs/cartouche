import {
  type DataFlowDiagram,
  dataFlowDiagramKind,
  type DataFlowElement,
  layoutDataFlowDiagram,
  parseDataFlowDiagram,
} from '@gravionlabs/cartouche-dfd';
import {
  ancestorsOf,
  DIRECTIONS,
  nestingOf,
  type Point,
  type Rect,
  SPACINGS,
} from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import payments from '../../../testdata/data-flow-diagram/payments.dfd.yaml?raw';
import shop from '../../../testdata/data-flow-diagram/shop.dfd.yaml?raw';

const aDiagram = (fields: Partial<DataFlowDiagram>): DataFlowDiagram => ({
  ...dataFlowDiagramKind.create('A'),
  ...fields,
});
const element = (id: string, fields: Partial<DataFlowElement> = {}): DataFlowElement => ({
  id,
  type: 'process',
  name: id,
  ...fields,
});

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

/** Elements on others that they do not lie in, elements that stick out, and labels on cards or labels. */
function collisions(diagram: DataFlowDiagram): string[] {
  const { elements, labels, legend, bounds } = layoutDataFlowDiagram(diagram);
  const nesting = nestingOf(diagram.elements);
  const box = (id: string) => elements.get(id)!;
  const found: string[] = [];
  diagram.elements.forEach(({ id }, i) => {
    const parent = nesting.parentOf.get(id);
    if (parent !== undefined && !inside(box(id), box(parent))) found.push(`${id} out of ${parent}`);
    for (const other of diagram.elements.slice(i + 1)) {
      const nested =
        ancestorsOf(nesting, id).includes(other.id) || ancestorsOf(nesting, other.id).includes(id);
      if (!nested && overlap(box(id), box(other.id))) found.push(`${id} on ${other.id}`);
    }
  });
  const cards = diagram.elements.filter(({ type }) => type !== 'boundary');
  labels.forEach((label, i) => {
    for (const { id } of cards) {
      if (overlap(label.box, box(id))) found.push(`label ${label.linkId} on ${id}`);
    }
    for (const other of labels.slice(i + 1)) {
      if (overlap(label.box, other.box)) found.push(`label ${label.linkId} on ${other.linkId}`);
    }
  });
  if (legend) {
    for (const [id, rect] of elements) if (overlap(rect, legend.box)) found.push(`${id} on legend`);
  }
  for (const rect of [...elements.values(), ...labels.map((label) => label.box)]) {
    if (!inside(rect, bounds)) found.push('out of bounds');
  }
  return found;
}

/** Diagrams without positions: elements and boundaries in boundaries, flows between any of them. */
const unplaced: fc.Arbitrary<DataFlowDiagram> = fc
  .array(
    fc.record({
      type: fc.constantFrom('external', 'process', 'store', 'boundary'),
      name: fc.constantFrom('a', 'Check the order', 'x'.repeat(40)),
      parent: fc.option(fc.nat(11), { nil: undefined }),
    }),
    { minLength: 1, maxLength: 12 },
  )
  .chain((made) => {
    const elements = made.map(({ type, name, parent }, i): DataFlowElement => {
      // Only an earlier boundary holds, so that there is no circle.
      const holder = parent !== undefined && parent < i && made[parent]!.type === 'boundary';
      return { id: `e${i}`, type, name, ...(holder ? { parent: `e${parent}` } : {}) };
    });
    const id = fc.constantFrom(...elements.map((e) => e.id), 'nowhere');
    return fc
      .record({
        direction: fc.constantFrom(...DIRECTIONS),
        spacing: fc.constantFrom(...SPACINGS),
        ends: fc.array(fc.record({ from: id, to: id }), { maxLength: 12 }),
      })
      .map(({ ends, ...rest }) =>
        aDiagram({ ...rest, elements, flows: ends.map((end, i) => ({ ...end, id: `f${i}` })) }),
      );
  });

describe('layoutDataFlowDiagram', () => {
  it('lays nothing on another, and a boundary around what lies in it', () => {
    fc.assert(
      fc.property(unplaced, (diagram) => {
        expect(collisions(diagram)).toEqual([]);
      }),
      { numRuns: 200 },
    );
  }, 30_000);

  it.each(
    DIRECTIONS.flatMap((direction) => SPACINGS.map((spacing) => [direction, spacing] as const)),
  )('keeps the labels of the sample free, %s, %s', (direction, spacing) => {
    expect(collisions({ ...parseDataFlowDiagram(payments), direction, spacing })).toEqual([]);
  });

  it('keeps given positions and encloses them, with those it places itself beside them', () => {
    const { elements } = layoutDataFlowDiagram(parseDataFlowDiagram(shop));
    expect(elements.get('customer')).toMatchObject({ x: 0, y: 120 });
    expect(elements.get('web')).toMatchObject({ x: 360, y: 120 });
    expect(elements.get('partner')).toMatchObject({ x: 1200, y: -40 });
    const cloud = elements.get('cloud')!;
    // Its left border is the padding of 40 away from what lies in it.
    expect(cloud.x).toBe(320);
    expect(inside(elements.get('web')!, cloud)).toBe(true);
    expect(inside(elements.get('internal')!, cloud)).toBe(true);
    expect(inside(elements.get('billing')!, elements.get('internal')!)).toBe(true);
  });

  it('keeps the position of an element that others name as their parent but that is no boundary', () => {
    const { elements } = layoutDataFlowDiagram(
      aDiagram({
        elements: [
          element('a', { position: { x: 500, y: 300 } }),
          element('b', { parent: 'a', position: { x: 0, y: 0 } }),
        ],
      }),
    );
    expect(elements.get('a')).toMatchObject({ x: 500, y: 300 });
    expect(elements.get('b')).toMatchObject({ x: 0, y: 0 });
  });

  it('leads a flow around an element that lies between its ends', () => {
    const column = ['a', 'b', 'c'].map((id, i) => element(id, { position: { x: 0, y: 150 * i } }));
    const { elements, routes } = layoutDataFlowDiagram(
      aDiagram({ elements: column, flows: [{ id: 'f', from: 'a', to: 'c' }] }),
    );
    const line = routes.get('f')!;
    const pieces = line.slice(1).map((to, i): Rect => {
      const from: Point = line[i]!;
      return {
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        width: Math.abs(from.x - to.x),
        height: Math.abs(from.y - to.y),
      };
    });
    expect(pieces.filter((piece) => overlap(piece, elements.get('b')!))).toEqual([]);
  });

  it('ends a flow on the round corner of a process, not on its box', () => {
    // The loop leaves at the right, above the middle, where the corner is still round.
    const gap = (type: DataFlowElement['type']) => {
      const { elements, routes } = layoutDataFlowDiagram(
        aDiagram({ elements: [element('a', { type })], flows: [{ id: 'f', from: 'a', to: 'a' }] }),
      );
      const { x, width } = elements.get('a')!;
      return x + width - routes.get('f')![0]!.x;
    };
    expect(gap('external')).toBe(0);
    expect(gap('process')).toBeGreaterThan(0);
  });

  it('gives an unknown end no line, and an empty diagram no room', () => {
    const lost = layoutDataFlowDiagram(
      aDiagram({
        elements: [element('a')],
        flows: [{ id: 'f', from: 'a', to: 'nobody', text: 'data' }],
      }),
    );
    expect(lost.routes.size).toBe(0);
    expect(lost.labels).toEqual([]);
    const empty = layoutDataFlowDiagram(aDiagram({}));
    expect(empty.bounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(empty.legend).toBeUndefined();
  });
});
