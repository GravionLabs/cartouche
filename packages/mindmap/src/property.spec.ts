import {
  layoutMindMap,
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  type MindMap,
  type MindMapNode,
  parseMindMap,
  renderMindMapSvg,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips, RUNS, text } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';

describe('mind map file, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMap);
  itRefusesBadInput(
    mindMaps,
    parseMindMap,
    serializeMindMap,
    { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A' },
    [...new Set(Object.values(FIELDS).flat())],
  );
});

describe('mind map JSON, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMapJson);
});

/** Maps with more and longer branches than those for the file, and some nodes to fold. */
const { tree } = fc.letrec<{ tree: MindMapNode }>((tie) => ({
  tree: fc.record({
    id: fc.constant(''),
    text: fc.oneof(
      text,
      fc.string({ minLength: 30, maxLength: 120 }),
      fc.array(text, { maxLength: 4 }).map((lines) => lines.join('\n')),
    ),
    children: fc.oneof(
      { maxDepth: 3, depthSize: 'small' },
      fc.constant<MindMapNode[]>([]),
      fc.array(tie('tree'), { maxLength: 5 }),
    ),
  }),
}));

function numbered(node: MindMapNode, next: () => number): MindMapNode {
  return { ...node, id: `n${next()}`, children: node.children.map((c) => numbered(c, next)) };
}

const drawn = fc.record({
  map: tree.map((root): MindMap => {
    let id = 0;
    return {
      kind: MIND_MAP_KIND,
      version: MIND_MAP_VERSION,
      name: 'A',
      root: numbered(root, () => id++),
    };
  }),
  folded: fc.array(fc.nat(30), { maxLength: 5 }).map((ids) => new Set(ids.map((i) => `n${i}`))),
});

const copy = (map: MindMap): MindMap => JSON.parse(JSON.stringify(map)) as MindMap;

/** Whether two rectangles share more than an edge. */
const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A horizontal or vertical segment as a thin rectangle. */
const segment = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x) || 0.001,
  height: Math.abs(a.y - b.y) || 0.001,
});

describe('mind map layout, property-based', () => {
  it('lets no two nodes or marks overlap and no line cross them', () => {
    fc.assert(
      fc.property(drawn, ({ map, folded }) => {
        const { elements, routes, marks } = layoutMindMap(map, folded);
        const boxes = [...elements.values(), ...[...marks.values()].flat()];
        // Rounding must not decide: the ends of the lines touch the edges of their nodes.
        const inner = boxes.map((b) => ({
          x: b.x + 0.01,
          y: b.y + 0.01,
          width: b.width - 0.02,
          height: b.height - 0.02,
        }));
        inner.forEach((box, i) => {
          for (const other of inner.slice(i + 1)) expect(overlap(box, other)).toBe(false);
        });
        for (const route of routes.values()) {
          route.slice(1).forEach((to, i) => {
            const line = segment(route[i]!, to);
            expect(inner.filter((box) => overlap(box, line))).toEqual([]);
          });
        }
      }),
      RUNS,
    );
  });

  it('gives the same places and the same picture every time', () => {
    fc.assert(
      fc.property(drawn, ({ map, folded }) => {
        expect(layoutMindMap(copy(map), new Set(folded))).toEqual(layoutMindMap(map, folded));
        expect(renderMindMapSvg(copy(map))).toBe(renderMindMapSvg(map));
      }),
      RUNS,
    );
  });
});
