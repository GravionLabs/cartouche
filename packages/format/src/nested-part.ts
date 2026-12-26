// A part of a diagram whose elements lie in others, to draw it alone.

import { ancestorsOf, nestingOf, type Placeable } from './nesting';
import type { Rect } from './point';

/**
 * The selected elements, those inside them and those around them all, in the order of the diagram,
 * or `undefined` when `ids` name no element. Each without others inside has the place `rects` draws
 * it at; one with others inside has none, as it follows from them. `selected` has the ids of the
 * selected elements and of those inside them, without those only around.
 */
export function partNested<E extends Placeable>(
  elements: readonly E[],
  rects: ReadonlyMap<string, Rect>,
  ids: readonly string[],
): { elements: readonly E[]; selected: ReadonlySet<string> } | undefined {
  const chosen = new Set(ids);
  const nesting = nestingOf(elements);
  const selected = new Set<string>();
  const kept = new Set<string>();
  for (const { id } of elements) {
    const around = ancestorsOf(nesting, id);
    if (!chosen.has(id) && !around.some((a) => chosen.has(a))) continue;
    selected.add(id);
    for (const one of [id, ...around]) kept.add(one);
  }
  if (selected.size === 0) return undefined;

  return {
    elements: elements
      .filter(({ id }) => kept.has(id))
      .map((element) => {
        const { position: _, ...fields } = element;
        if (nesting.childrenOf.has(element.id)) return fields as unknown as E;
        const { x, y } = rects.get(element.id)!;
        return { ...element, position: { x, y } };
      }),
    selected,
  };
}
