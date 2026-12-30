import {
  busiestSide,
  layoutAnnotations,
  straightRoutes,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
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
import { drawActivityFlows } from './flows';
import { type ActivityLaneBand, laneBands, moveIntoLanes } from './lanes';
import type { ActivityDiagram, ActivityFlow, ActivityNode } from './model';
import { activitySize, flowText, NAME_GAP } from './size';

export interface ActivityDiagramLayout extends DiagramLayout {
  /**
   * The straight line of each flow by its id, from the box of `from` to the box of `to`. A flow from
   * or to an unknown node has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
  /** The band of each lane, in the order of the diagram; unset without lanes. */
  readonly lanes?: readonly ActivityLaneBand[];
  /** The strip after the last lane with the nodes outside all lanes; unset without any. */
  readonly outside?: Rect;
}

/**
 * Places every node and flow. Given positions are kept; the same diagram gives the same layout, in
 * whole pixels.
 *
 * Nodes without a position are placed in layers, in the direction and spacing of the diagram; where
 * some are placed already, to the right of those. A flow that leads back is the one turned around
 * for the layers, seen from where the flow starts, wherever that is placed.
 *
 * With lanes, the nodes of a lane are then moved across the flow into its band (`moveIntoLanes`),
 * unless the diagram says where its lanes are (`laneSpans`).
 * The bands take part in `bounds`, not in `elements`.
 *
 * Notes and frames come last and move nothing: they follow from the places of all the others.
 */
export function layoutActivityDiagram(diagram: ActivityDiagram): ActivityDiagramLayout {
  const layout = layoutNodes(diagram);
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The nodes, the flows and the lanes. */
function layoutNodes(diagram: ActivityDiagram): ActivityDiagramLayout {
  const options = { direction: diagram.direction, spacing: diagram.spacing };
  const sideways = isHorizontal(diagram.direction ?? 'top-bottom');
  const flowsAt = busiestSide(diagram.flows);
  const sizes = new Map(
    diagram.nodes.map((n) => [n.id, activitySize(n, sideways, flowsAt.get(n.id))]),
  );

  const rects = new Map<string, Rect>();
  /** The room a free node takes in the layers: a decision with room for its name on both sides. */
  const rooms = new Map<string, Size>();
  for (const { id, position } of diagram.nodes) {
    if (position) rects.set(id, { ...position, ...sizes.get(id)! });
  }

  const free = diagram.nodes.filter(({ position }) => !position);
  if (free.length > 0) {
    const ids = new Set(free.map(({ id }) => id));
    for (const n of free) rooms.set(n.id, roomOf(n, sizes.get(n.id)!, sideways));
    const graph = layoutGraph(
      {
        nodes: free.map(({ id }) => ({ id, ...rooms.get(id)! })),
        edges: withoutCycles(
          searchStarts(diagram, ids),
          diagram.flows.filter((f) => ids.has(f.from) && ids.has(f.to)).map(edge),
        ),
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

  const direction = diagram.direction ?? 'top-bottom';
  const lanes = diagram.lanes?.length ? diagram.lanes : undefined;
  const spans =
    lanes && (diagram.laneSpans ?? moveIntoLanes(lanes, diagram.nodes, direction, rects, rooms));

  const routes = straightRoutes(diagram.flows, rects);
  // In the order of the diagram, whatever was placed first.
  const elements = new Map<string, Rect>(diagram.nodes.map(({ id }) => [id, rects.get(id)!]));
  for (const [id, points] of routes) {
    elements.set(id, unionRects(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  const all = [...elements.values()];
  const bounds = all.length > 0 ? unionRects(all) : { x: 0, y: 0, width: 0, height: 0 };
  if (!lanes || !spans) return { bounds, elements, routes };

  // The names of the lanes come before everything that is drawn, also lines that go around.
  const { flows, names, guards } = drawActivityFlows(diagram, { bounds, elements, routes });
  const drawn = [
    ...diagram.nodes.map(({ id }) => rects.get(id)!),
    ...flows.flatMap(({ points }) => points.map((point) => ({ ...point, width: 0, height: 0 }))),
    ...[...names, ...guards].map(({ box }) => box),
  ];
  const bands = laneBands(lanes, spans, direction, drawn);
  return {
    bounds: unionRects([...all, ...bands.lanes, ...(bands.outside ? [bands.outside] : [])]),
    elements,
    routes,
    ...bands,
  };
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
function withAnnotations(
  layout: ActivityDiagramLayout,
  diagram: ActivityDiagram,
  annotated: readonly Annotation[],
): ActivityDiagramLayout {
  const { flows, names, guards } = drawActivityFlows(diagram, layout);
  const lines = new Map(flows.map(({ flow, points }) => [flow.id, points]));
  const bands = layout.lanes ?? [];
  const boxes = new Map(layout.elements);
  for (const band of bands) boxes.set(band.id, band);
  // A flow and a decision as they are drawn, with their texts.
  for (const [id, points] of lines) {
    boxes.set(id, unionRects(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  for (const { elementId, box } of [...names, ...guards]) {
    boxes.set(elementId, unionRects([boxes.get(elementId)!, box]));
  }
  const annotations = layoutAnnotations(annotated, {
    boxes,
    lines,
    taken: [
      ...diagram.nodes.map(({ id }) => layout.elements.get(id)!),
      ...[...names, ...guards].map(({ box }) => box),
      ...bands.map(({ heading }) => heading),
    ],
  });
  const elements = new Map(layout.elements);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  const bounds = unionRects([
    ...elements.values(),
    ...bands,
    ...(layout.outside ? [layout.outside] : []),
  ]);
  return { ...layout, bounds, elements, annotations };
}

/**
 * The free nodes in the order in which the search for flows that lead back starts from them: the
 * initial ones, those that flows from placed nodes lead to (from initial ones first), those that no
 * flow from a free node leads to, then all others.
 */
function searchStarts({ nodes, flows }: ActivityDiagram, free: ReadonlySet<string>): string[] {
  const initial = new Set(nodes.filter((n) => n.type === 'initial').map(({ id }) => id));
  const entries = flows
    .filter(({ from, to }) => !free.has(from) && free.has(to))
    .sort((a, b) => Number(initial.has(b.from)) - Number(initial.has(a.from)));
  const entered = new Set(flows.filter(({ from }) => free.has(from)).map(({ to }) => to));
  return [
    ...[...free].filter((id) => initial.has(id)),
    ...entries.map(({ to }) => to),
    ...[...free].filter((id) => !entered.has(id)),
    ...free,
  ];
}

/**
 * The edges with each one turned around that leads back in a depth-first search from `starts`, so
 * that `layoutGraph` finds no cycle and does not choose by the order of the nodes. The turned ones
 * come last, as where it turns them itself.
 */
function withoutCycles(starts: readonly string[], edges: readonly GraphEdge[]): GraphEdge[] {
  const out = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    const known = out.get(e.source);
    if (known) known.push(e);
    else out.set(e.source, [e]);
  }
  const visited = new Set<string>();
  const path = new Set<string>();
  const turned = new Set<GraphEdge>();
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    visited.add(id);
    path.add(id);
    for (const e of out.get(id) ?? []) {
      // A flow from a node to itself stays as it is.
      if (e.target !== id && path.has(e.target)) turned.add(e);
      else visit(e.target);
    }
    path.delete(id);
  };
  starts.forEach(visit);
  return [
    ...edges.filter((e) => !turned.has(e)),
    ...[...turned].map((e) => ({ ...e, source: e.target, target: e.source })),
  ];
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
