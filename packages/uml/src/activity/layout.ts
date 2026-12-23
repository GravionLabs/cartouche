import { straightRoutes, textSize } from '@gravionlabs/cartouche-drawing';
import {
  type DiagramLayout,
  type GraphEdge,
  isHorizontal,
  layoutGraph,
  type Point,
  type Rect,
  SPACING_GAPS,
  type Size,
  unionRects,
} from '@gravionlabs/cartouche-format';
import type { ActivityDiagram, ActivityFlow, ActivityNode } from './model';
import { activitySize, flowText } from './size';

/** Room between a decision and its name. */
export const NAME_GAP = 4;

export interface ActivityDiagramLayout extends DiagramLayout {
  /**
   * The straight line of each flow by its id, from the box of `from` to the box of `to`. A flow from
   * or to an unknown node has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every node and flow. Given positions are kept; the same diagram gives the same layout, in
 * whole pixels.
 *
 * Nodes without a position are placed in layers, in the direction and spacing of the diagram; where
 * some are placed already, to the right of those. A flow that leads back is the one turned around
 * for the layers, seen from where the flow starts.
 */
export function layoutActivityDiagram(diagram: ActivityDiagram): ActivityDiagramLayout {
  const options = { direction: diagram.direction, spacing: diagram.spacing };
  const sideways = isHorizontal(diagram.direction ?? 'top-bottom');
  const flowsAt = busiestSide(diagram.flows);
  const sizes = new Map(
    diagram.nodes.map((n) => [n.id, activitySize(n, sideways, flowsAt.get(n.id))]),
  );

  const rects = new Map<string, Rect>();
  for (const { id, position } of diagram.nodes) {
    if (position) rects.set(id, { ...position, ...sizes.get(id)! });
  }

  // The layers follow a search from the first nodes: from the initial ones, so that a flow back to
  // an earlier node is the one turned around.
  const free = diagram.nodes
    .filter(({ position }) => !position)
    .sort((a, b) => Number(b.type === 'initial') - Number(a.type === 'initial'));
  if (free.length > 0) {
    const ids = new Set(free.map(({ id }) => id));
    /** The room a node takes in the layers: a decision with room for its name on both sides. */
    const rooms = new Map(free.map((n) => [n.id, roomOf(n, sizes.get(n.id)!, sideways)]));
    const graph = layoutGraph(
      {
        nodes: free.map(({ id }) => ({ id, ...rooms.get(id)! })),
        edges: diagram.flows.filter((f) => ids.has(f.from) && ids.has(f.to)).map(edge),
      },
      options,
    );
    const fixed = [...rects.values()];
    const box = fixed.length > 0 ? unionRects(fixed) : undefined;
    const start = box
      ? { x: box.x + box.width + SPACING_GAPS[diagram.spacing ?? 'normal'].node, y: box.y }
      : { x: 0, y: 0 };
    for (const [id, room] of graph.nodes) {
      const size = sizes.get(id)!;
      rects.set(id, {
        x: room.x + (room.width - size.width) / 2 - graph.bounds.x + start.x,
        y: room.y + (room.height - size.height) / 2 - graph.bounds.y + start.y,
        ...size,
      });
    }
  }
  for (const [id, rect] of rects) rects.set(id, rounded(rect));

  const routes = straightRoutes(diagram.flows, rects);
  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>(diagram.nodes.map(({ id }) => [id, rects.get(id)!]));
  for (const [id, points] of routes) {
    elements.set(id, unionRects(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  const all = [...elements.values()];
  const bounds = all.length > 0 ? unionRects(all) : { x: 0, y: 0, width: 0, height: 0 };
  return { bounds, elements, routes };
}

/** For each node, how many flows leave it or how many lead to it, whichever is more. */
function busiestSide(flows: readonly ActivityFlow[]): Map<string, number> {
  const count = (ids: readonly string[]) => {
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  };
  const most = count(flows.map(({ from }) => from));
  for (const [id, n] of count(flows.map(({ to }) => to))) {
    most.set(id, Math.max(n, most.get(id) ?? 0));
  }
  return most;
}

function roomOf({ type, name }: ActivityNode, size: Size, sideways: boolean): Size {
  if (type !== 'decision' || !name) return size;
  const text = textSize(name);
  return sideways
    ? { width: size.width, height: size.height + 2 * (text.height + NAME_GAP) }
    : { width: size.width + 2 * (text.width + NAME_GAP), height: size.height };
}

/** The edge of a flow, with room for its guard. */
function edge(flow: ActivityFlow): GraphEdge {
  const { id, from, to } = flow;
  const text = flowText(flow);
  return { id, source: from, target: to, ...(text ? { label: textSize(text) } : {}) };
}

/** `+ 0` turns `-0` into `0`. */
const rounded = ({ x, y, width, height }: Rect): Rect => ({
  x: Math.round(x) + 0,
  y: Math.round(y) + 0,
  width: Math.round(width) + 0,
  height: Math.round(height) + 0,
});
