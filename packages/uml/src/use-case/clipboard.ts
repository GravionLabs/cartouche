// Taking a part of a use case diagram over into the same or another one, as pure functions.

import type { Point } from '@gravionlabs/cartouche-format';
import { copyNested, type NestedPasting, pasteNested } from '../nested/clipboard';
import { addUseCaseElement, addUseCaseRelation, setUseCaseParent } from './edits';
import { layoutUseCaseDiagram } from './layout';
import {
  USE_CASE_DIAGRAM_KIND,
  USE_CASE_DIAGRAM_VERSION,
  type UseCaseDiagram,
  type UseCaseElement,
} from './model';
import { inSystems } from './systems';

/**
 * The selected elements as a diagram of their own, or `undefined` when there are none: the use cases
 * in a selected system come with it, and so do the relations whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyUseCaseElements(
  diagram: UseCaseDiagram,
  ids: readonly string[],
): UseCaseDiagram | undefined {
  const elements = copyNested(
    inSystems(diagram.elements),
    layoutUseCaseDiagram(diagram).elements,
    ids,
  );
  if (!elements) return undefined;
  const copied = new Set(elements.map(({ id }) => id));
  return {
    kind: USE_CASE_DIAGRAM_KIND,
    version: USE_CASE_DIAGRAM_VERSION,
    name: diagram.name,
    elements,
    relations: diagram.relations.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

const PASTING: NestedPasting<UseCaseDiagram, UseCaseElement> = {
  elements: ({ elements }) => inSystems(elements),
  rects: (diagram) => layoutUseCaseDiagram(diagram).elements,
  isOriginal: (element, { name, type }) => element.name === name && element.type === type,
  // The edit gives an id of its own.
  add: addUseCaseElement,
  setParent: setUseCaseParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const ids: string[] = [];
    for (const { id: _, from, to, ...fields } of copy.relations) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addUseCaseRelation(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      ids.push(next.relations.at(-1)!.id);
    }
    return { diagram: next, ids };
  },
};

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. An element is
 * taken for the original of a copied one when it has its id, name and type.
 */
export function pasteUseCaseElements(
  diagram: UseCaseDiagram,
  copy: UseCaseDiagram,
  middle?: Point,
): { diagram: UseCaseDiagram; ids: readonly string[] } {
  return pasteNested(PASTING, diagram, { ...copy, elements: inSystems(copy.elements) }, middle);
}
