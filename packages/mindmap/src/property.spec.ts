// @vitest-environment jsdom
// Mermaid needs a document.
import {
  addChild,
  addSibling,
  changeNode,
  copyMindMapBranches,
  layoutMindMap,
  MIND_MAP_KIND,
  MIND_MAP_VERSION,
  type MindMap,
  type MindMapNode,
  moveNode,
  parseMindMap,
  pasteMindMapBranches,
  removeNode,
  renderMindMapMarkdown,
  renderMindMapMermaid,
  renderMindMapSvg,
  serializeMindMap,
  serializeMindMapJson,
} from '@gravionlabs/cartouche-mindmap';
import { ANNOTATION_FIELDS, type Point, type Rect } from '@gravionlabs/cartouche-format';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FIELDS } from './fields';
import { itRefusesBadInput, itRoundTrips, nonEmpty, RUNS, text } from './testing-arbitraries';
import { mindMaps } from './testing-diagrams';
import { outline, read } from './testing-mermaid';

describe('mind map file, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMap);
  itRefusesBadInput(
    mindMaps,
    parseMindMap,
    serializeMindMap,
    { kind: MIND_MAP_KIND, version: MIND_MAP_VERSION, name: 'A' },
    [...new Set([...Object.values(FIELDS), ...Object.values(ANNOTATION_FIELDS)].flat())],
  );
});

describe('mind map JSON, property-based', () => {
  itRoundTrips(mindMaps, parseMindMap, serializeMindMapJson);
});

/** The mind map with these texts in turn, also ones of only white space or empty. */
function renamed(model: MindMap, texts: readonly string[]): MindMap {
  let count = 0;
  const node = (of: MindMapNode): MindMapNode => ({
    ...of,
    text: texts[count++ % texts.length]!,
    children: of.children.map(node),
  });
  return { ...model, name: texts[0]!, description: texts[1]!, root: node(model.root) };
}

const anyTexts = fc.tuple(mindMaps, fc.array(text, { minLength: 2, maxLength: 5 }));

describe('mind map Mermaid, property-based', () => {
  it('gives Mermaid text that it parses to the same tree, for any mind map', async () => {
    await fc.assert(
      fc.asyncProperty(anyTexts, async ([generated, texts]) => {
        for (const model of [generated, renamed(generated, texts)]) {
          const tree = await read(renderMindMapMermaid(model));
          expect(outline(tree, (n) => n.children)).toEqual(outline(model.root, (n) => n.children));
        }
      }),
      RUNS,
    );
  }, 600_000);
});

describe('mind map Markdown, property-based', () => {
  it('writes one line for each node, indented as the node lies, for any texts', () => {
    fc.assert(
      fc.property(anyTexts, ([generated, texts]) => {
        const model = renamed(generated, texts);
        // Without the description and notes and frames, the page is the heading, a blank line and the list.
        const page = renderMindMapMarkdown({ ...model, description: '', annotations: undefined });
        const [, , ...list] = page.slice(0, -1).split('\n');
        expect(list.map((line) => line.indexOf('- ') / 2)).toEqual(
          outline(model.root, (n) => n.children),
        );
        // Nothing within an item starts a list, a heading or a rule of its own.
        for (const line of list) expect(line).not.toMatch(/^ *- ([-+=#>*_`~|<]|\d+[.)]|$)/);
      }),
      RUNS,
    );
  });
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

const ids = (node: MindMapNode): string[] => [node.id, ...node.children.flatMap(ids)];

describe('mind map edits, property-based', () => {
  const step = fc.record({
    edit: fc.constantFrom('child', 'sibling', 'change', 'move', 'remove', 'paste'),
    node: fc.nat(),
    other: fc.nat(),
    place: fc.option(fc.nat(3), { nil: undefined }),
    text: nonEmpty,
  });

  it('keeps any map readable with the same root, whatever is done to it', () => {
    fc.assert(
      fc.property(mindMaps, fc.array(step, { maxLength: 8 }), (start, steps) => {
        let map = start;
        for (const { edit, node, other, place, text } of steps) {
          const all = ids(map.root);
          const id = all[node % all.length]!;
          const target = all[other % all.length]!;
          const copy = copyMindMapBranches(map, [id]);
          map = {
            child: () => addChild(map, id, { text }, place),
            sibling: () => addSibling(map, id, place ? 'after' : 'before', { text }),
            change: () => changeNode(map, id, { text }),
            move: () => moveNode(map, id, target, place),
            remove: () => removeNode(map, id),
            paste: () => (copy ? pasteMindMapBranches(map, copy, target, place).diagram : map),
          }[edit]();
          expect(map.root.id).toBe(start.root.id);
        }
        expect(parseMindMap(serializeMindMap(map))).toStrictEqual(map);
      }),
      RUNS,
    );
  });
});
