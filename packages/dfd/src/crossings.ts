// Which trust boundaries a flow crosses. The drawing and whatever checks a diagram ask here.

import { ancestorsOf, nestingOf } from '@gravionlabs/cartouche-format';
import type { DataFlowDiagram, DataFlowElement } from './model';
import { inBoundaries } from './nesting';

/**
 * The boundaries each flow crosses, by the id of the flow: those that hold exactly one of its ends, at
 * any depth, in the order the data passes them. A boundary does not hold itself: a flow between it and
 * something in it crosses it, one between it and something outside of it does not.
 *
 * A flow that crosses none is left out, and so is one from or to an element that does not exist. A
 * `parent` that does not exist or is no boundary holds nothing, nor does one that closes a circle.
 */
export function crossingsOf({
  elements,
  flows,
}: Pick<DataFlowDiagram, 'elements' | 'flows'>): ReadonlyMap<string, readonly DataFlowElement[]> {
  const nesting = nestingOf(inBoundaries(elements));
  const byId = new Map(elements.map((element) => [element.id, element]));
  const crossings = new Map<string, readonly DataFlowElement[]>();
  for (const { id, from, to } of flows) {
    if (!byId.has(from) || !byId.has(to)) continue;
    const around = { from: ancestorsOf(nesting, from), to: ancestorsOf(nesting, to) };
    const left = around.from.filter((boundary) => !around.to.includes(boundary));
    const entered = around.to.filter((boundary) => !around.from.includes(boundary)).reverse();
    const crossed = [...left, ...entered].map((boundary) => byId.get(boundary)!);
    if (crossed.length > 0) crossings.set(id, crossed);
  }
  return crossings;
}
