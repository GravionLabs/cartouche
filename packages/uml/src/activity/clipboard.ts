// Taking a part of an activity diagram over into the same or another one, as pure functions.

import { placesFor, type Point, unionRects } from '@gravionlabs/cartouche-format';
import { addActivityFlow, addActivityNode } from './edits';
import { layoutActivityDiagram } from './layout';
import {
  ACTIVITY_DIAGRAM_KIND,
  ACTIVITY_DIAGRAM_VERSION,
  type ActivityDiagram,
  type ActivityNode,
} from './model';

/**
 * The selected nodes as a diagram of their own, or `undefined` when there are none, with the flows
 * whose two ends are copied. Each node has the place it is drawn at.
 */
export function copyActivityElements(
  diagram: ActivityDiagram,
  ids: readonly string[],
): ActivityDiagram | undefined {
  const selected = new Set(ids);
  const nodes = diagram.nodes.filter((n) => selected.has(n.id));
  if (nodes.length === 0) return undefined;

  const { elements } = layoutActivityDiagram(diagram);
  const copied = new Set(nodes.map((n) => n.id));
  return {
    kind: ACTIVITY_DIAGRAM_KIND,
    version: ACTIVITY_DIAGRAM_VERSION,
    name: diagram.name,
    nodes: nodes.map((node) => {
      const { x, y } = elements.get(node.id)!;
      return { ...node, position: { x, y } };
    }),
    flows: diagram.flows.filter((f) => copied.has(f.from) && copied.has(f.to)),
  };
}

/**
 * The elements of `copy` added to the diagram under new ids; no element that was there changes.
 * `ids` are those of the added ones.
 *
 * A node is taken for the original of a copied one when it has its id, name and type. The copies
 * then stand beside the originals; without originals they stand around `middle`. They get free
 * places as their positions if what is there is then drawn where it was; else the automatic layout
 * places them, as where a position would move nodes it places.
 */
export function pasteActivityElements(
  diagram: ActivityDiagram,
  copy: ActivityDiagram,
  middle?: Point,
): { diagram: ActivityDiagram; ids: readonly string[] } {
  if (copy.nodes.length === 0) return { diagram, ids: [] };

  const drawn = layoutActivityDiagram(diagram).elements;
  const shape = layoutActivityDiagram(copy).elements;
  const original = ({ id, name, type }: ActivityNode) =>
    diagram.nodes.find((n) => n.id === id && n.name === name && n.type === type);
  const originals = copy.nodes.flatMap((n) => original(n) ?? []);
  const block = unionRects(copy.nodes.map((n) => shape.get(n.id)!));
  const places = placesFor(
    block,
    diagram.nodes.map((n) => drawn.get(n.id)!),
    originals.length > 0 ? unionRects(originals.map((n) => drawn.get(n.id)!)) : undefined,
    middle,
  );

  /** The diagram with the copies, their block at `place`; without one they have no positions. */
  const add = (place: Point | undefined) => {
    let next = diagram;
    const nodeIds = new Map<string, string>();
    for (const { id, position: _, ...fields } of copy.nodes) {
      const { x, y } = shape.get(id)!;
      next = addActivityNode(next, {
        ...fields,
        ...(place ? { position: { x: x + place.x - block.x, y: y + place.y - block.y } } : {}),
      });
      nodeIds.set(id, next.nodes.at(-1)!.id);
    }
    const ids = [...nodeIds.values()];
    for (const { id: _, from, to, ...fields } of copy.flows) {
      const ends = { from: nodeIds.get(from), to: nodeIds.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addActivityFlow(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      ids.push(next.flows.at(-1)!.id);
    }
    return { diagram: next, ids };
  };

  /** Whether all nodes that were there are drawn where they were. */
  const unmoved = (next: ActivityDiagram): boolean => {
    const after = layoutActivityDiagram(next).elements;
    return diagram.nodes.every(({ id }) => {
      const [a, b] = [drawn.get(id)!, after.get(id)!];
      return a.x === b.x && a.y === b.y;
    });
  };

  for (const place of places) {
    const result = add(place);
    if (unmoved(result.diagram)) return result;
  }
  return add(undefined);
}
