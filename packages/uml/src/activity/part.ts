import { busiestSide } from '@gravionlabs/cartouche-drawing';
import {
  framedIds,
  isHorizontal,
  partAnnotations,
  type Point,
  type Rect,
} from '@gravionlabs/cartouche-format';
import { activityDiagramAnnotations } from './annotations';
import type { LaneSpans } from './lanes';
import { type ActivityDiagramLayout, layoutActivityDiagram } from './layout';
import type { ActivityDiagram, ActivityLane, ActivityNode } from './model';
import { activitySize } from './size';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name nothing
 * of it: the selected nodes, the lanes they are in and the flows between them. Nodes stay where they
 * are drawn; a bar, which gets shorter with fewer flows, keeps its middle. Lanes keep their place
 * and width, and the one before a lane that is left out reaches to the next. Notes and frames go
 * with the selected nodes, see {@link partAnnotations}. The description is left out, as it speaks of
 * the whole diagram.
 */
export function activityDiagramPart(
  diagram: ActivityDiagram,
  ids: readonly string[],
): ActivityDiagram | undefined {
  const selected = new Set(framedIds(activityDiagramAnnotations, diagram, ids));
  const chosen = diagram.nodes.filter((n) => selected.has(n.id));

  const kept = new Set(chosen.map((n) => n.id));
  const flows = diagram.flows.filter((f) => kept.has(f.from) && kept.has(f.to));
  const layout = layoutActivityDiagram(diagram);
  const { elements } = layout;
  const annotations = partAnnotations(activityDiagramAnnotations, diagram, {
    selected: ids,
    taken: [...kept, ...flows.map(({ id }) => id)],
    places: elements,
  });
  if (chosen.length === 0 && annotations.length === 0) return undefined;
  const sideways = isHorizontal(diagram.direction ?? 'top-bottom');
  const flowsAt = busiestSide(flows);
  const nodes = chosen.map((node) => {
    const { x, y, width, height } = elements.get(node.id)!;
    const size = activitySize(node, sideways, flowsAt.get(node.id));
    const position: Point = { x: x + (width - size.width) / 2, y: y + (height - size.height) / 2 };
    return { ...node, position };
  });

  const around = new Set(chosen.map((n) => n.lane));
  const lanes = diagram.lanes?.filter((lane) => around.has(lane.id));
  const { description: _, lanes: __, annotations: ___, ...rest } = diagram;
  return {
    ...rest,
    ...(lanes?.length ? { lanes, laneSpans: spansOf(lanes, chosen, layout, sideways) } : {}),
    nodes,
    flows,
    ...(annotations.length > 0 && { annotations }),
  };
}

/**
 * Where `lanes` are in the whole diagram, without gaps between them, and the strip outside all lanes
 * if one of `nodes` is in it.
 */
function spansOf(
  lanes: readonly ActivityLane[],
  nodes: readonly ActivityNode[],
  layout: ActivityDiagramLayout,
  rows: boolean,
): LaneSpans {
  const spanOf = ({ x, y, width, height }: Rect) =>
    rows ? { start: y, end: y + height } : { start: x, end: x + width };
  const bands = new Map(layout.lanes?.map((band) => [band.id, spanOf(band)]));
  const inStrip = nodes.some((n) => !bands.has(n.lane!));
  const outside = inStrip && layout.outside ? spanOf(layout.outside) : undefined;
  const spans = lanes.map((lane) => bands.get(lane.id)!);
  return {
    lanes: spans.map(({ start, end }, i) => ({
      start,
      end: spans[i + 1]?.start ?? outside?.start ?? end,
    })),
    ...(outside ? { outside } : {}),
  };
}
