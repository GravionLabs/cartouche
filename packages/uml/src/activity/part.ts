import { isHorizontal, type Point } from '@gravionlabs/cartouche-format';
import { busiestSide, layoutActivityDiagram } from './layout';
import type { ActivityDiagram } from './model';
import { activitySize } from './size';

/**
 * The part of the diagram that `ids` select, to draw it alone, or `undefined` when they name no
 * node: the selected nodes, the lanes they are in and the flows between them. Nodes stay where they
 * are drawn; a bar, which gets shorter with fewer flows, keeps its middle. The description is left
 * out, as it speaks of the whole diagram.
 */
export function activityDiagramPart(
  diagram: ActivityDiagram,
  ids: readonly string[],
): ActivityDiagram | undefined {
  const selected = new Set(ids);
  const chosen = diagram.nodes.filter((n) => selected.has(n.id));
  if (chosen.length === 0) return undefined;

  const kept = new Set(chosen.map((n) => n.id));
  const flows = diagram.flows.filter((f) => kept.has(f.from) && kept.has(f.to));
  const { elements } = layoutActivityDiagram(diagram);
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
  const { description: _, lanes: __, ...rest } = diagram;
  return { ...rest, ...(lanes?.length ? { lanes } : {}), nodes, flows };
}
