// What lies on what in a layout, for the specs.

import { ancestorsOf, nestingOf, type Rect } from '@gravionlabs/cartouche-format';
import { layoutFlowchart } from './layout';
import type { Flowchart } from './model';
import { flowchartSize } from './size';

export const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Every node that lies on another one that it is not inside of, every node that sticks out of its
 * group, and every label on a node, a heading or another label.
 */
export function collisions(flowchart: Flowchart): string[] {
  const { elements, labels, frames } = layoutFlowchart(flowchart);
  const nesting = nestingOf(flowchart.nodes);
  const boxes = flowchart.nodes.map((node) => ({ node, box: elements.get(node.id)! }));
  const found: string[] = [];
  boxes.forEach(({ node, box }, i) => {
    const above = ancestorsOf(nesting, node.id);
    const parent = above[0] === undefined ? undefined : elements.get(above[0])!;
    if (
      parent &&
      !(
        box.x >= parent.x &&
        box.y >= parent.y &&
        box.x + box.width <= parent.x + parent.width &&
        box.y + box.height <= parent.y + parent.height
      )
    ) {
      found.push(`${node.id} out of its group`);
    }
    for (const other of boxes.slice(i + 1)) {
      const nested =
        above.includes(other.node.id) || ancestorsOf(nesting, other.node.id).includes(node.id);
      if (!nested && overlap(box, other.box)) found.push(`${node.id} on ${other.node.id}`);
    }
  });
  const solid = boxes.map(({ node, box }) => ({
    name: node.id,
    box: frames.has(node.id) ? { ...box, height: flowchartSize(node, true).height } : box,
  }));
  const marks = labels.map(({ linkId, box }) => ({ name: `label ${linkId}`, box }));
  marks.forEach((mark, i) => {
    for (const other of [...solid, ...marks.slice(i + 1)]) {
      if (overlap(mark.box, other.box)) found.push(`${mark.name} on ${other.name}`);
    }
  });
  return found;
}
