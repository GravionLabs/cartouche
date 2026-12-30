// A part of a diagram whose elements lie in others, to draw it alone.

import { framedIds, partAnnotations } from './annotation-clipboard';
import type { Annotation, AnnotationSupport } from './annotations';
import { ancestorsOf, nestingOf, type Placeable } from './nesting';
import type { Rect } from './point';

/**
 * The selected elements, those inside them and those around them all, in the order of the diagram,
 * or `undefined` when `ids` name no element. Each without others inside has the place `rects` draws
 * it at; one with others inside has none, as it follows from them. `selected` has the ids of the
 * selected elements and of those inside them, without those only around.
 */
function partNested<E extends Placeable>(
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

interface Line {
  readonly id: string;
  readonly from: string;
  readonly to: string;
}

/**
 * The part of a diagram of such elements that `ids` select, or `undefined` when they name nothing of
 * it: the selected elements and those inside them, with the elements around them, each where `places`
 * draws it, the lines between the selected ones, and the notes and frames that go with these; see
 * {@link partAnnotations}. `annotations` is there only when there are some.
 */
export function partLinked<T, E extends Placeable, L extends Line>(
  support: AnnotationSupport<T>,
  model: T,
  ids: readonly string[],
  all: {
    readonly elements: readonly E[];
    readonly lines: readonly L[];
    readonly places: ReadonlyMap<string, Rect>;
  },
):
  | {
      readonly elements: readonly E[];
      readonly lines: readonly L[];
      readonly annotated: { readonly annotations?: readonly Annotation[] };
    }
  | undefined {
  const { places } = all;
  const part = partNested(all.elements, places, framedIds(support, model, ids));
  const { elements, selected } = part ?? { elements: [], selected: new Set<string>() };
  const lines = all.lines.filter(({ from, to }) => selected.has(from) && selected.has(to));
  const annotations = partAnnotations(support, model, {
    selected: ids,
    taken: [...selected, ...lines.map(({ id }) => id)],
    places,
  });
  if (elements.length + annotations.length === 0) return undefined;
  return { elements, lines, annotated: annotations.length > 0 ? { annotations } : {} };
}
