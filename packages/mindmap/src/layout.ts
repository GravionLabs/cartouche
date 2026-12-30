// The tree on both sides of its root. The layered layout of `packages/format` knows one direction
// only, so this is a layout of its own.
//
// Every subtree has a horizontal band of its own, as high as the higher of its node and the bands of
// its children together. The bands of siblings lie one below the other, and the children of a node
// lie beyond its outer edge. So no two nodes overlap, and a line, which runs in the gap between a node
// and its children and stays in the band of its node, crosses no node.

import { layoutAnnotations } from '@gravionlabs/cartouche-drawing';
import type { Annotation, DiagramLayout, Point, Rect, Size } from '@gravionlabs/cartouche-format';
import type { MindMap, MindMapNode } from './model';
import { nodeSize } from './size';
import { allIds } from './tree';

/** Between a node and its children; the lines turn in the middle of it. */
const GAP_X = 48;
/** Between the bands of two siblings. */
const GAP_Y = 12;
/** The width and height of the mark of a folded node, and its room from the node. */
const MARK = 14;
const MARK_GAP = 4;

/** `right` is 1, `left` is -1. */
type Direction = 1 | -1;

export interface MindMapLayout extends DiagramLayout {
  /** The line to each node but the root, from its parent to it, by its id. */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /**
   * The marks of each folded node that has children, by its id: one beside it, on the side where its
   * children would be; the root has one for each side that has branches.
   */
  readonly marks: ReadonlyMap<string, readonly Rect[]>;
}

/** A node that is shown, with its size and the height of its band. */
interface Branch {
  readonly id: string;
  readonly size: Size;
  readonly band: number;
  readonly folded: boolean;
  readonly children: readonly Branch[];
}

/** The height of bands one below the other; nothing without any. */
const stacked = (branches: readonly Branch[]): number =>
  branches.reduce((sum, { band }) => sum + band + GAP_Y, branches.length > 0 ? -GAP_Y : 0);

function measure(node: MindMapNode, folded: ReadonlySet<string>): Branch {
  const size = nodeSize(node);
  const closed = folded.has(node.id) && node.children.length > 0;
  const children = closed ? [] : node.children.map((child) => measure(child, folded));
  return {
    id: node.id,
    size,
    band: Math.max(size.height, stacked(children)),
    folded: closed,
    children,
  };
}

/**
 * How many children of the root go to the right: the first ones, as many as make the heights of the
 * two sides differ least; of two equal choices the one with more on the right.
 */
function rightCount(branches: readonly Branch[]): number {
  const total = branches.reduce((sum, { band }) => sum + band + GAP_Y, 0);
  let [count, best, right] = [0, Infinity, 0];
  branches.forEach(({ band }, index) => {
    right += band + GAP_Y;
    const difference = Math.abs(2 * right - total);
    if (difference <= best) [count, best] = [index + 1, difference];
  });
  return count;
}

/**
 * The places of the nodes: the root around the origin, the first of its branches on the right, the
 * others on the left, each side from top to bottom in the order of the file. The branches of the nodes
 * in `folded` are left out. The same map and set give the same places.
 *
 * The sides are chosen from the whole map, so that folding a branch never moves another one across.
 *
 * Notes and frames come last and move nothing. Those of hidden nodes alone are left out.
 */
export function layoutMindMap(
  { root, annotations }: MindMap,
  folded: ReadonlySet<string> = new Set(),
): MindMapLayout {
  const elements = new Map<string, Rect>();
  const routes = new Map<string, readonly Point[]>();
  const marks = new Map<string, readonly Rect[]>();

  const { width, height } = nodeSize(root);
  const center: Rect = { x: -width / 2, y: -height / 2, width, height };
  elements.set(root.id, center);

  const markAt = (box: Rect, direction: Direction): Rect => ({
    x: direction > 0 ? box.x + box.width + MARK_GAP : box.x - MARK_GAP - MARK,
    y: box.y + (box.height - MARK) / 2,
    width: MARK,
    height: MARK,
  });

  /** Puts the branches beside `parent`, their bands together centered on the middle of it. */
  const place = (branches: readonly Branch[], parent: Rect, direction: Direction): void => {
    const edge = direction > 0 ? parent.x + parent.width : parent.x;
    const from = { x: edge, y: parent.y + parent.height / 2 };
    const turn = edge + (direction * GAP_X) / 2;
    const near = edge + direction * GAP_X;
    let top = from.y - stacked(branches) / 2;
    for (const branch of branches) {
      const middle = top + branch.band / 2;
      const box: Rect = {
        x: direction > 0 ? near : near - branch.size.width,
        y: middle - branch.size.height / 2,
        ...branch.size,
      };
      elements.set(branch.id, box);
      routes.set(branch.id, [
        from,
        { x: turn, y: from.y },
        { x: turn, y: middle },
        { x: near, y: middle },
      ]);
      if (branch.folded) marks.set(branch.id, [markAt(box, direction)]);
      place(branch.children, box, direction);
      top += branch.band + GAP_Y;
    }
  };

  const all = root.children.map((child) => measure(child, new Set()));
  const split = rightCount(all);
  const sides = [
    [root.children.slice(0, split), 1],
    [root.children.slice(split), -1],
  ] as const;
  const closed = folded.has(root.id);
  for (const [children, direction] of sides) {
    if (children.length === 0) continue;
    if (closed) marks.set(root.id, [...(marks.get(root.id) ?? []), markAt(center, direction)]);
    else
      place(
        children.map((child) => measure(child, folded)),
        center,
        direction,
      );
  }

  const layout: MindMapLayout = {
    bounds: boundsOf([...elements.values(), ...[...marks.values()].flat()]),
    elements,
    routes,
    marks,
  };
  return annotations ? withAnnotations(layout, root, annotations) : layout;
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
function withAnnotations(
  layout: MindMapLayout,
  root: MindMapNode,
  annotated: readonly Annotation[],
): MindMapLayout {
  const { bounds, elements: nodes, routes, marks } = layout;
  const all = allIds(root);
  // A note of an unknown node is shown, without a line; one of a hidden node is hidden with it.
  const shown = annotated.filter(
    (annotation) =>
      annotation.type === 'frame' ||
      annotation.to === undefined ||
      nodes.has(annotation.to) ||
      !all.has(annotation.to),
  );
  const annotations = layoutAnnotations(shown, {
    boxes: nodes,
    // A line belongs to no node that a note could name.
    lines: new Map(),
    otherLines: [...routes.values()],
    taken: [...nodes.values(), ...[...marks.values()].flat()],
  });
  const elements = new Map(nodes);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  return { ...layout, bounds: boundsOf([bounds, ...elements.values()]), elements, annotations };
}

/** The smallest rectangle around the boxes, of which there is at least the root. */
function boundsOf(boxes: readonly Rect[]): Rect {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of boxes) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
