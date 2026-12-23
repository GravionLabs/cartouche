import {
  byPair,
  overlaps,
  PARALLEL_GAP,
  RectIndex,
  straightRoutes,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  type GraphEdge,
  layoutGraph,
  type Point,
  type Rect,
  SPACING_GAPS,
  type Size,
} from '@gravionlabs/cartouche-format';
import { transitionText } from './labels';
import type { State, StateDiagram, Transition } from './model';
import { ancestorsOf, type Nesting, nestingOf } from './nesting';
import { stateSize } from './size';

/**
 * Room between the border of a state and the states inside it; below its heading too. A transition
 * of a state to itself fits into it.
 */
export const STATE_PADDING = 40;

export interface StateDiagramLayout extends DiagramLayout {
  /**
   * The line of each transition by its id, from the border of `from` to the border of `to`. A
   * transition from or to an unknown state has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every state and transition. Given positions are kept, and a state with others inside
 * encloses them; the same diagram gives the same layout, in whole pixels.
 *
 * States without a position are placed in layers, in the direction and spacing of the diagram. Where
 * some states of one level are placed already, by a position of their own or of a state inside them,
 * the others go to the right of them, or else below.
 */
export function layoutStateDiagram(diagram: StateDiagram): StateDiagramLayout {
  const options = { direction: diagram.direction, spacing: diagram.spacing };
  const gap = SPACING_GAPS[diagram.spacing ?? 'normal'].node;
  const nesting = nestingOf(diagram.states);
  const { parentOf, childrenOf, roots } = nesting;
  const sizes = new Map(diagram.states.map((s) => [s.id, stateSize(s, childrenOf.has(s.id))]));

  const subtree = (state: State): State[] => [
    state,
    ...(childrenOf.get(state.id) ?? []).flatMap(subtree),
  ];
  /** Whether a state or one inside it has a position. */
  const isFixed = (state: State): boolean =>
    childrenOf.has(state.id)
      ? childrenOf.get(state.id)!.some(isFixed)
      : state.position !== undefined;
  const given = diagram.states.flatMap((s) =>
    s.position && !childrenOf.has(s.id)
      ? [{ id: s.id, rect: { ...s.position, ...sizes.get(s.id)! } }]
      : [],
  );

  const rects = new Map<string, Rect>();

  /** Places the states of one level; `holder` is the state they lie in. */
  const arrange = (level: readonly State[], holder?: string): void => {
    const fixed = level.filter(isFixed);
    for (const state of fixed) {
      const children = childrenOf.get(state.id);
      if (!children) {
        rects.set(state.id, { ...state.position!, ...sizes.get(state.id)! });
        continue;
      }
      arrange(children, state.id);
      const inside = children.map(({ id }) => rects.get(id)!);
      rects.set(state.id, enclose(union(inside), sizes.get(state.id)!));
    }

    const free = level.filter((s) => !isFixed(s)).flatMap(subtree);
    if (free.length === 0) return;
    const ids = new Set(free.map(({ id }) => id));
    const graph = layoutGraph(
      {
        nodes: free.map(({ id }) => {
          const size = sizes.get(id)!;
          const parent = parentOf.get(id);
          return {
            id,
            ...size,
            ...(parent !== undefined && ids.has(parent) ? { parent } : {}),
            ...(childrenOf.has(id) ? { padding: STATE_PADDING, heading: size.height } : {}),
          };
        }),
        edges: diagram.transitions.filter((t) => ids.has(t.from) && ids.has(t.to)).map(edge),
      },
      options,
    );
    const block = graph.bounds;
    const at = (start: Point): [string, Rect][] =>
      [...graph.nodes].map(([id, rect]) => [
        id,
        { ...rect, x: rect.x - block.x + start.x, y: rect.y - block.y + start.y },
      ]);

    let start: Point = { x: 0, y: 0 };
    if (fixed.length > 0) {
      const box = union(fixed.map(({ id }) => rects.get(id)!));
      const inside = new Set(level.flatMap(subtree).map(({ id }) => id));
      // What stands where it was put, outside of the state these lie in.
      const others =
        holder === undefined ? [] : given.filter(({ id }) => !inside.has(id)).map((g) => g.rect);
      const beside = { x: right(box) + gap, y: box.y };
      const below = { x: box.x, y: bottom(box) + gap };
      start = [beside, below].find((candidate) => {
        const placed = { ...candidate, width: block.width, height: block.height };
        return !others.some((other) => overlaps(placed, other));
      }) ?? { x: box.x, y: bottom(union([box, ...others])) + gap };
    }
    for (const [id, rect] of at(start)) rects.set(id, rect);
  };
  arrange(roots);

  // From the inside to the outside, so that rounding cannot let anything stick out.
  for (const [id, rect] of rects) rects.set(id, rounded(rect));

  const routes = routeTransitions(diagram.transitions, rects, nesting);
  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>(diagram.states.map(({ id }) => [id, rects.get(id)!]));
  for (const [id, points] of routes) {
    elements.set(id, union(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  return { bounds: union([...elements.values()]), elements, routes };
}

/** The edge of a transition, with room for its label. */
function edge(transition: Transition): GraphEdge {
  const { id, from, to } = transition;
  const text = transitionText(transition);
  return { id, source: from, target: to, ...(text ? { label: textSize(text) } : {}) };
}

/**
 * The first line of each transition: straight from border to border, a loop for one to the same
 * state, and between a state and one that holds it a straight piece inside the holder.
 */
function routeTransitions(
  transitions: readonly Transition[],
  rects: ReadonlyMap<string, Rect>,
  nesting: Nesting,
): Map<string, readonly Point[]> {
  const known = transitions.filter(({ from, to }) => rects.has(from) && rects.has(to));
  const holds = (holder: string, id: string) => ancestorsOf(nesting, id).includes(holder);
  const within = known.filter(({ from, to }) => holds(from, to) || holds(to, from));
  const nested = new Set(within);
  const routes = straightRoutes(
    known.filter((t) => !nested.has(t)),
    rects,
  );

  for (const pair of byPair(within).values()) {
    pair.forEach((transition, index) => {
      const { from, to } = transition;
      const inward = holds(from, to);
      const [inner, outer] = inward ? [to, from] : [from, to];
      const ancestors = new Set(ancestorsOf(nesting, inner));
      const obstacles = new RectIndex(
        [...rects].flatMap(([id, rect]) => (id === inner || ancestors.has(id) ? [] : [rect])),
      );
      const offset = (index - (pair.length - 1) / 2) * PARALLEL_GAP;
      const line = shortWay(rects.get(inner)!, rects.get(outer)!, offset, obstacles);
      routes.set(transition.id, inward ? [line[1]!, line[0]!] : line);
    });
  }
  // In the order of the diagram.
  return new Map(known.map(({ id }) => [id, routes.get(id)!]));
}

/**
 * The straight line from a side of a state to the border of one that holds it: the one through the
 * fewest cards, and among those the shortest; to the right and left and below before above, where
 * the heading is.
 */
function shortWay(inner: Rect, outer: Rect, offset: number, obstacles: RectIndex): Point[] {
  const x = Math.round(inner.x + inner.width / 2 + offset);
  const y = Math.round(inner.y + inner.height / 2 + offset);
  const ways: Point[][] = [
    [
      { x: inner.x, y },
      { x: outer.x, y },
    ],
    [
      { x: right(inner), y },
      { x: right(outer), y },
    ],
    [
      { x, y: bottom(inner) },
      { x, y: bottom(outer) },
    ],
    [
      { x, y: inner.y },
      { x, y: outer.y },
    ],
  ];
  const cost = ([a, b]: Point[]) => {
    const through = new Set<Rect>();
    obstacles.collect(
      {
        x: Math.min(a!.x, b!.x),
        y: Math.min(a!.y, b!.y),
        width: Math.abs(a!.x - b!.x),
        height: Math.abs(a!.y - b!.y),
      },
      through,
    );
    return { crossed: through.size, length: Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y) };
  };
  return ways
    .map((way) => ({ way, ...cost(way) }))
    .sort((a, b) => a.crossed - b.crossed || a.length - b.length)[0]!.way;
}

/** The rectangle of a state around what lies in it; at least as wide as its heading needs. */
function enclose(inside: Rect, heading: Size): Rect {
  return {
    x: inside.x - STATE_PADDING,
    y: inside.y - heading.height - STATE_PADDING,
    width: Math.max(heading.width, inside.width + 2 * STATE_PADDING),
    height: inside.height + heading.height + 2 * STATE_PADDING,
  };
}

const right = ({ x, width }: Rect): number => x + width;
const bottom = ({ y, height }: Rect): number => y + height;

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
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    far = Math.max(far, right(rect));
    low = Math.max(low, bottom(rect));
  }
  return { x: left, y: top, width: far - left, height: low - top };
}
