import {
  byPair,
  layoutAnnotations,
  LOOP,
  PARALLEL_GAP,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
  type DiagramLayout,
  isHorizontal,
  layoutGraph,
  type Point,
  type Rect,
  type Size,
  SPACING_GAPS,
} from '@gravionlabs/cartouche-format';
import { END_ROOM } from './markers';
import type { ErDiagram, Relationship } from './model';
import { relationshipRoutes } from './ports';
import { drawErRelationships } from './relations';
import { entitySize } from './size';

export interface ErDiagramLayout extends DiagramLayout {
  /**
   * The line of each relationship by its id, from the border of `from` over its bends to the border
   * of `to`, not yet at right angles. A relationship to an unknown entity has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every entity and relationship. Given positions are kept; the same diagram gives the same
 * layout, in whole pixels. The entities without a position are placed by `layoutGraph`, to the right
 * of those that have one.
 *
 * Between two related entities it leaves room for the signs and the labels of their relationships,
 * and above and to the right of an entity related to itself room for the loops.
 *
 * Notes and frames come last and move nothing: they follow from the places of all the others.
 */
export function layoutErDiagram(diagram: ErDiagram): ErDiagramLayout {
  const { direction, spacing } = diagram;
  const { node: gap, layer } = SPACING_GAPS[spacing ?? 'normal'];
  const across = isHorizontal(direction ?? 'top-bottom');
  const sizes = new Map(diagram.entities.map((e) => [e.id, entitySize(e)]));
  const known = diagram.relationships.filter(({ from, to }) => sizes.has(from) && sizes.has(to));
  const links = known.filter(({ from, to }) => from !== to);

  /** How far the loops of an entity reach above and to the right of it. */
  const loops = new Map<string, number>();
  for (const { from, to } of known) {
    if (from === to) loops.set(from, loops.has(from) ? loops.get(from)! + PARALLEL_GAP : LOOP);
  }

  const rooms = new Map([...byPair(links)].map(([key, pair]) => [key, roomOf(pair)]));

  const entities = new Map<string, Rect>();
  for (const { id, position } of diagram.entities) {
    if (position) entities.set(id, { ...position, ...sizes.get(id)! });
  }
  const free = diagram.entities.filter((e) => !e.position);
  const ids = new Set(free.map(({ id }) => id));
  const graph = layoutGraph(
    {
      nodes: free.map(({ id }) => {
        const { width, height } = sizes.get(id)!;
        const reach = loops.get(id) ?? 0;
        return { id, width: width + reach, height: height + reach };
      }),
      edges: [...rooms].flatMap(([, { pair, text, size }]) =>
        pair
          .filter(({ from, to }) => ids.has(from) && ids.has(to))
          .map(({ id, from, to }) => ({
            id,
            source: from,
            target: to,
            // Only along the flow: across it, a wider edge would only spread the diagram.
            // dagre gives no place to a label without a width or a height.
            label: across
              ? {
                  width: Math.max(1, text.width, size.width - layer),
                  height: Math.max(1, text.height),
                }
              : {
                  width: Math.max(1, text.width),
                  height: Math.max(1, text.height, size.height - layer),
                },
          })),
      ),
    },
    { direction, spacing },
  );

  const fixed = [...entities.values()];
  // To the right of what has a position, with room for its loops and the texts between the two.
  const beside = Math.max(gap, ...[...rooms.values()].map(({ size }) => size.width));
  const origin =
    fixed.length > 0
      ? {
          x:
            fixed.reduce((far, r) => Math.max(far, r.x + r.width), -Infinity) +
            [...loops.values()].reduce((a, b) => Math.max(a, b), 0) +
            beside,
          y: fixed.reduce((top, r) => Math.min(top, r.y), Infinity),
        }
      : { x: 0, y: 0 };
  for (const { id } of free) {
    const at = graph.nodes.get(id)!;
    entities.set(id, {
      x: origin.x + at.x - graph.bounds.x,
      y: origin.y + at.y - graph.bounds.y + (loops.get(id) ?? 0),
      ...sizes.get(id)!,
    });
  }

  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>(
    diagram.entities.map(({ id }) => [id, rounded(entities.get(id)!)]),
  );
  const routes = relationshipRoutes(known, elements);
  for (const [id, points] of routes) {
    elements.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  const layout = { bounds: union([...elements.values()]), elements, routes };
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
function withAnnotations(
  layout: ErDiagramLayout,
  diagram: ErDiagram,
  annotated: readonly Annotation[],
): ErDiagramLayout {
  const { relationships, signs, texts } = drawErRelationships(diagram, layout);
  const lines = new Map(relationships.map(({ relationship, points }) => [relationship.id, points]));
  const boxes = new Map(layout.elements);
  // A relationship as it is drawn, with its label.
  for (const [id, points] of lines) {
    boxes.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  for (const { relationshipId, box } of texts) {
    boxes.set(relationshipId, union([boxes.get(relationshipId)!, box]));
  }
  const annotations = layoutAnnotations(annotated, {
    boxes,
    lines,
    taken: [
      ...diagram.entities.map(({ id }) => boxes.get(id)!),
      ...signs,
      ...texts.map(({ box }) => box),
    ],
  });
  const elements = new Map(layout.elements);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  return { ...layout, bounds: union([...elements.values()]), elements, annotations };
}

/** The room the relationships between the same two entities need between them. */
function roomOf(pair: readonly Relationship[]): {
  readonly pair: readonly Relationship[];
  /** The largest label. */
  readonly text: Size;
  /** For entities side by side (`width`) and one above the other (`height`). */
  readonly size: Size;
} {
  let width = 0;
  let height = 0;
  // Labels of several relationships go one above the other.
  let stacked = 0;
  for (const { label } of pair) {
    if (!label) continue;
    const size = textSize(label);
    width = Math.max(width, size.width);
    height = Math.max(height, size.height);
    stacked += size.height;
  }
  return {
    pair,
    text: { width, height },
    size: { width: width + 2 * END_ROOM, height: stacked + 2 * END_ROOM },
  };
}

/** `+ 0` turns `-0` into `0`. */
const rounded = ({ x, y, width, height }: Rect): Rect => ({
  x: Math.round(x) + 0,
  y: Math.round(y) + 0,
  width: Math.round(width) + 0,
  height: Math.round(height) + 0,
});

/** The smallest rectangle around all; an empty one at the origin for none. */
function union(rects: readonly Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let [left, top, far, low] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, width, height } of rects) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    far = Math.max(far, x + width);
    low = Math.max(low, y + height);
  }
  return { x: left, y: top, width: far - left, height: low - top };
}
