// What the gestures on the canvas do to a deployment diagram; each is one call of
// `DocumentStore.apply`.
import {
  addDeploymentElement,
  addDeploymentRelation,
  changeDeploymentElement,
  changeDeploymentRelation,
  clearDeploymentPositions,
  DEPLOYMENT_PADDING,
  DEPLOYMENT_RELATION_KINDS,
  type DeploymentDiagram,
  type DeploymentElement,
  type DeploymentElementType,
  type DeploymentRelationKind,
  deploymentSize,
  fitsDeploymentRelationEnd,
  layoutDeploymentDiagram,
  mayLieInDeployment,
  moveDeploymentElement,
  removeDeploymentElement,
  removeDeploymentRelation,
  setDeploymentDirection,
  setDeploymentParent,
  setDeploymentSpacing,
} from '@gravionlabs/cartouche-uml';
import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  type Point,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import {
  addedBeside,
  arrangeableIn,
  arrangingMoves,
  movedInDiagram,
  type NestedKind,
} from '../nested-changes';
import type { NextRules } from '../next-changes';
import { elementName, TYPE_TEXTS } from './deployment-texts';

/** How nodes hold elements. */
export const DEPLOYMENT_NESTING: NestedKind<DeploymentDiagram, DeploymentElement> = {
  elements: ({ elements }) => elements,
  withElements: (diagram, elements) => ({ ...diagram, elements }),
  rects: (diagram) => layoutDeploymentDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  mayHold: (parent, element) => mayLieInDeployment(element.type, parent.type),
  setParent: setDeploymentParent,
  move: (diagram, id, by) => moveDeploymentElement(diagram, id, by),
  firstPlace: (parent) => ({
    x: DEPLOYMENT_PADDING,
    y: deploymentSize(parent, true).height + DEPLOYMENT_PADDING,
  }),
  nameOf: elementName,
};

/** Stores where elements were moved to, with those inside them. */
export const moveElements = (
  diagram: DeploymentDiagram,
  moves: readonly CanvasMove[],
): DeploymentDiagram => movedInDiagram(DEPLOYMENT_NESTING, diagram, moves);

/** What a drawn line becomes, or why it becomes nothing. */
export type DrawnLine =
  | {
      readonly from: DeploymentElement;
      readonly to: DeploymentElement;
      readonly kind: DeploymentRelationKind;
    }
  | { readonly refused: string };

/** The one relation that fits the ends of a line; nothing for an end that is no element. */
export function drawnLine(
  { elements }: DeploymentDiagram,
  { sourceId, targetId }: CanvasLink,
): DrawnLine | undefined {
  const from = elements.find((e) => e.id === sourceId);
  const to = elements.find((e) => e.id === targetId);
  if (!from || !to) return undefined;
  const kind = DEPLOYMENT_RELATION_KINDS.find(
    (k) => fitsDeploymentRelationEnd(k, from.type) && fitsDeploymentRelationEnd(k, to.type),
  );
  if (!kind) {
    return {
      refused: `No relation between ${elementName(from)} and ${elementName(to)}: a communication path connects two nodes, a dependency two artifacts`,
    };
  }
  if (from === to) {
    return { refused: `${elementName(from)} cannot be related to itself` };
  }
  return { from, to, kind };
}

export function relate(
  diagram: DeploymentDiagram,
  { from, to, kind }: { from: string; to: string; kind: DeploymentRelationKind },
): { diagram: DeploymentDiagram; id?: string } {
  const next = addDeploymentRelation(diagram, { kind, from, to });
  return next === diagram ? { diagram } : { diagram: next, id: next.relations.at(-1)?.id };
}

/** A relation whose end was dragged elsewhere; nothing changes where its kind does not allow it. */
export function moveRelationEnd(
  diagram: DeploymentDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): DeploymentDiagram {
  return changeDeploymentRelation(diagram, id, {
    from: sourceId,
    to: targetId,
  });
}

/** Removes the relations, and the elements with those inside and all their relations. */
export function removeElements(
  diagram: DeploymentDiagram,
  ids: readonly string[],
): DeploymentDiagram {
  return ids.reduce(
    (next, id) => removeDeploymentRelation(removeDeploymentElement(next, id), id),
    diagram,
  );
}

/** A new element with a name no element has. */
export function addNewElement(
  diagram: DeploymentDiagram,
  type: DeploymentElementType,
  parent?: string,
): { diagram: DeploymentDiagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]}${n}`;
  const next = addDeploymentElement(diagram, {
    type,
    name,
    ...(parent === undefined ? {} : { parent }),
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/** What may follow an element where a line was let go. */
export const DEPLOYMENT_NEXT: NextRules<
  DeploymentDiagram,
  DeploymentElement,
  DeploymentElementType,
  DeploymentRelationKind
> = {
  nesting: DEPLOYMENT_NESTING,
  types: ['node', 'artifact'],
  typeOf: ({ type }) => type,
  add: (diagram, type) => addNewElement(diagram, type),
  ends: (diagram, link) => {
    const line = drawnLine(diagram, link);
    if (!line || 'refused' in line) return line;
    return { from: line.from, to: line.to, kinds: [line.kind], asks: false };
  },
  relate,
};

/** A new element of the same type beside another one; see {@link addedBeside}. */
export function addElementBeside(
  diagram: DeploymentDiagram,
  beside: string,
): { diagram: DeploymentDiagram; id?: string } {
  const type = diagram.elements.find((e) => e.id === beside)?.type;
  if (!type) return { diagram };
  return addedBeside(DEPLOYMENT_NESTING, diagram, beside, (next, parent) =>
    addNewElement(next, type, parent),
  );
}

/** Nothing changes for an empty name. */
export function renameElement(
  diagram: DeploymentDiagram,
  id: string,
  name: string,
): DeploymentDiagram {
  return changeDeploymentElement(diagram, id, {
    name: name.trim() || undefined,
  });
}

/** The selected elements that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = (
  { elements }: DeploymentDiagram,
  ids: readonly string[],
): readonly string[] => arrangeableIn(elements, ids);

export function alignElements(
  diagram: DeploymentDiagram,
  ids: readonly string[],
  alignment: Alignment,
): DeploymentDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeElements(
  diagram: DeploymentDiagram,
  ids: readonly string[],
  axis: Axis,
): DeploymentDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: DeploymentDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): DeploymentDiagram {
  const { elements } = layoutDeploymentDiagram(diagram);
  return moveElements(diagram, arrangingMoves(diagram.elements, elements, ids, least, places));
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: DeploymentDiagram, direction: Direction): DeploymentDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setDeploymentDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: DeploymentDiagram, spacing: Spacing): DeploymentDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setDeploymentSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an element has a given position. */
export const isArranged = ({ elements }: DeploymentDiagram): boolean =>
  elements.some((e) => e.position);

/** Leaves the place of every element to the automatic layout. */
export const clearPositions = clearDeploymentPositions;

/**
 * The relation under another label, without the space around it; an empty one removes it. The label
 * as it is changes nothing.
 */
export function changeLabel(
  diagram: DeploymentDiagram,
  id: string,
  label: string,
): DeploymentDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || label === (relation.label ?? '')) return diagram;
  return changeDeploymentRelation(diagram, id, { label: label.trim() });
}
