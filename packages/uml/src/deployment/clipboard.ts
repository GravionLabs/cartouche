// Taking a part of a deployment diagram over into the same or another one, as pure functions.

import {
  type Point,
  copyNested,
  type NestedPasting,
  type PastedPart,
  pasteNested,
} from '@gravionlabs/cartouche-format';
import { addDeploymentElement, addDeploymentRelation, setDeploymentParent } from './edits';
import { layoutDeploymentDiagram } from './layout';
import {
  DEPLOYMENT_DIAGRAM_KIND,
  DEPLOYMENT_DIAGRAM_VERSION,
  type DeploymentDiagram,
  type DeploymentElement,
} from './model';

/**
 * The selected elements as a diagram of their own, or `undefined` when there are none: the elements
 * inside a selected one come with it, and so do the relations whose two ends are copied; see
 * {@link copyNested}.
 */
export function copyDeploymentElements(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram | undefined {
  const elements = copyNested(diagram.elements, layoutDeploymentDiagram(diagram).elements, ids);
  if (!elements) return undefined;
  const copied = new Set(elements.map(({ id }) => id));
  return {
    kind: DEPLOYMENT_DIAGRAM_KIND,
    version: DEPLOYMENT_DIAGRAM_VERSION,
    name: diagram.name,
    elements,
    relations: diagram.relations.filter((r) => copied.has(r.from) && copied.has(r.to)),
  };
}

const PASTING: NestedPasting<DeploymentDiagram, DeploymentElement> = {
  elements: ({ elements }) => elements,
  rects: (diagram) => layoutDeploymentDiagram(diagram).elements,
  isOriginal: (element, { name, type }) => element.name === name && element.type === type,
  // The edit gives an id of its own.
  add: addDeploymentElement,
  setParent: setDeploymentParent,
  addLines: (diagram, copy, idOf) => {
    let next = diagram;
    const lineIds = new Map<string, string>();
    for (const { id, from, to, ...fields } of copy.relations) {
      const ends = { from: idOf.get(from), to: idOf.get(to) };
      if (ends.from === undefined || ends.to === undefined) continue;
      const added = addDeploymentRelation(next, { ...fields, from: ends.from, to: ends.to });
      if (added === next) continue;
      next = added;
      lineIds.set(id, next.relations.at(-1)!.id);
    }
    return { diagram: next, lineIds };
  },
};

/**
 * The elements of `copy` added to the diagram under new ids; see {@link pasteNested}. An element is
 * taken for the original of a copied one when it has its id, name and type.
 */
export function pasteDeploymentElements(
  diagram: DeploymentDiagram,
  copy: DeploymentDiagram,
  middle?: Point,
): PastedPart<DeploymentDiagram> {
  return pasteNested(PASTING, diagram, copy, middle);
}
