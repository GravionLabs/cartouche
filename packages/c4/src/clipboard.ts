// Taking a part of a C4 diagram over into the same or another one, as pure functions.

import {
  copyNested,
  type NestedPasting,
  type PastedPart,
  pasteNested,
  type Point,
} from '@gravionlabs/cartouche-format';
import { addC4Element, addC4Relation, type C4Layout, setC4Parent } from './edits';
import { C4_DIAGRAM_KIND, C4_DIAGRAM_VERSION, type C4Diagram, type C4Element } from './model';

/**
 * The selected elements as a diagram of their own, or `undefined` when there are none: the elements
 * inside a selected one come with it, and so do the relations whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyC4Elements(
  diagram: C4Diagram,
  ids: readonly string[],
  layout: C4Layout,
): C4Diagram | undefined {
  const elements = copyNested(diagram.elements, layout(diagram), ids);
  if (!elements) return undefined;
  const copied = new Set(elements.map(({ id }) => id));
  return {
    kind: C4_DIAGRAM_KIND,
    version: C4_DIAGRAM_VERSION,
    name: diagram.name,
    elements,
    relations: diagram.relations.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

const pasting = (layout: C4Layout): NestedPasting<C4Diagram, C4Element> => ({
  elements: ({ elements }) => elements,
  rects: layout,
  isOriginal: (element, { name, type }) => element.name === name && element.type === type,
  // The edit gives an id of its own.
  add: addC4Element,
  setParent: setC4Parent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const lineIds = new Map<string, string>();
    for (const { id, from, to, ...fields } of copy.relations) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addC4Relation(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      lineIds.set(id, next.relations.at(-1)!.id);
    }
    return { diagram: next, lineIds };
  },
});

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. An element is
 * taken for the original of a copied one when it has its id, name and type.
 */
export function pasteC4Elements(
  diagram: C4Diagram,
  copy: C4Diagram,
  layout: C4Layout,
  middle?: Point,
): PastedPart<C4Diagram> {
  return pasteNested(pasting(layout), diagram, copy, middle);
}
