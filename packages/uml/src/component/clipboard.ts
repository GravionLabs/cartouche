// Taking a part of a component diagram over into the same or another one, as pure functions.

import type { Point } from '@gravionlabs/cartouche-format';
import { copyNested, type NestedPasting, pasteNested } from '../nested/clipboard';
import { addComponentElement, addComponentRelation, setComponentParent } from './edits';
import { layoutComponentDiagram } from './layout';
import {
  COMPONENT_DIAGRAM_KIND,
  COMPONENT_DIAGRAM_VERSION,
  type ComponentDiagram,
  type ComponentElement,
} from './model';

/**
 * The selected elements as a diagram of their own, or `undefined` when there are none: the elements
 * inside a selected one come with it, and so do the relations whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyComponentElements(
  diagram: ComponentDiagram,
  ids: readonly string[],
): ComponentDiagram | undefined {
  const elements = copyNested(diagram.elements, layoutComponentDiagram(diagram).elements, ids);
  if (!elements) return undefined;
  const copied = new Set(elements.map(({ id }) => id));
  return {
    kind: COMPONENT_DIAGRAM_KIND,
    version: COMPONENT_DIAGRAM_VERSION,
    name: diagram.name,
    elements,
    relations: diagram.relations.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

const PASTING: NestedPasting<ComponentDiagram, ComponentElement> = {
  elements: ({ elements }) => elements,
  rects: (diagram) => layoutComponentDiagram(diagram).elements,
  isOriginal: (element, { name, type }) => element.name === name && element.type === type,
  // The edit gives an id of its own.
  add: addComponentElement,
  setParent: setComponentParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const ids: string[] = [];
    for (const { id: _, from, to, ...fields } of copy.relations) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addComponentRelation(next, { ...fields, from: ends.from, to: ends.to });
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
export function pasteComponentElements(
  diagram: ComponentDiagram,
  copy: ComponentDiagram,
  middle?: Point,
): { diagram: ComponentDiagram; ids: readonly string[] } {
  return pasteNested(PASTING, diagram, copy, middle);
}
