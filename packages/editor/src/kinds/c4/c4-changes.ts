// What the gestures on the canvas do to a C4 diagram; each is one call of `DocumentStore.apply`.
import {
  addC4Element,
  addC4Relation,
  alignC4Elements,
  C4_PADDING,
  type C4Diagram,
  type C4Element,
  type C4ElementType,
  c4Size,
  changeC4Element,
  changeC4Relation,
  distributeC4Elements,
  holdsElements,
  layoutC4Diagram,
  moveC4Element,
  removeC4Element,
  removeC4Relation,
  setC4Direction,
  setC4Parent,
  setC4Spacing,
} from '@gravionlabs/cartouche-c4';
import type { Alignment, Axis, Direction, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import { addedBeside, arrangeableIn, movedInDiagram, type NestedKind } from '../nested-changes';
import type { NextRules } from '../next-changes';
import { elementName, TYPE_TEXTS } from './c4-texts';

const rectsOf = (diagram: C4Diagram) => layoutC4Diagram(diagram).elements;

/** How boundaries hold elements. */
export const C4_NESTING: NestedKind<C4Diagram, C4Element> = {
  elements: ({ elements }) => elements,
  withElements: (diagram, elements) => ({ ...diagram, elements }),
  rects: rectsOf,
  spacing: ({ spacing }) => spacing,
  mayHold: (parent) => holdsElements(parent.type),
  setParent: setC4Parent,
  move: (diagram, id, by) => moveC4Element(diagram, id, by),
  firstPlace: (parent) => ({
    x: C4_PADDING,
    y: c4Size(parent, true).height + C4_PADDING,
  }),
  nameOf: elementName,
};

/** Stores where elements were moved to, with those inside them. */
export const moveElements = (diagram: C4Diagram, moves: readonly CanvasMove[]): C4Diagram =>
  movedInDiagram(C4_NESTING, diagram, moves);

/**
 * A relation from one element to another; nothing changes where one is a boundary or both are the
 * same.
 */
export function relate(
  diagram: C4Diagram,
  { sourceId, targetId }: CanvasLink,
): { diagram: C4Diagram; id?: string } {
  if (sourceId === targetId) return { diagram };
  const next = addC4Relation(diagram, { from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.relations.at(-1)?.id };
}

/** A relation whose end was dragged elsewhere; not to a boundary, nor to its other end. */
export function moveRelationEnd(
  diagram: C4Diagram,
  { id, sourceId, targetId }: CanvasRelink,
): C4Diagram {
  if (sourceId === targetId) return diagram;
  return changeC4Relation(diagram, id, { from: sourceId, to: targetId });
}

/** An empty text removes it. */
export function setRelationText(diagram: C4Diagram, id: string, text: string): C4Diagram {
  return changeC4Relation(diagram, id, { text: text.trim() || undefined });
}

/** Removes the relations and the elements; what lies in a removed element stays, one level up. */
export function removeElements(diagram: C4Diagram, ids: readonly string[]): C4Diagram {
  return ids.reduce((next, id) => removeC4Relation(removeC4Element(next, id), id), diagram);
}

/** A new element with a name no element has. */
export function addNewElement(
  diagram: C4Diagram,
  type: C4ElementType = 'system',
  parent?: string,
): { diagram: C4Diagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]}${n}`;
  const next = addC4Element(diagram, {
    type,
    name,
    ...(parent ? { parent } : {}),
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/**
 * What may follow an element where a line was let go: a boundary is only there to hold others. A
 * relation has no kinds.
 */
export const C4_NEXT: NextRules<
  C4Diagram,
  C4Element,
  Exclude<C4ElementType, 'boundary'>,
  'relation'
> = {
  nesting: C4_NESTING,
  types: ['person', 'system', 'container'],
  typeOf: ({ type }) => type,
  add: (diagram, type) => addNewElement(diagram, type),
  ends: (diagram, link) => {
    const from = diagram.elements.find((e) => e.id === link.sourceId);
    const to = diagram.elements.find((e) => e.id === link.targetId);
    if (!from || !to || relate(diagram, link).id === undefined) return undefined;
    return { from, to, kinds: ['relation'], asks: false };
  },
  relate: (diagram, { from, to }) => relate(diagram, { sourceId: from, targetId: to }),
};

/** A new element of the same type beside another one; see {@link addedBeside}. */
export function addElementBeside(
  diagram: C4Diagram,
  beside: string,
): { diagram: C4Diagram; id?: string } {
  const type = diagram.elements.find((e) => e.id === beside)?.type;
  if (!type) return { diagram };
  return addedBeside(C4_NESTING, diagram, beside, (next, parent) =>
    addNewElement(next, type, parent),
  );
}

/** Nothing changes for an empty name. */
export function renameElement(diagram: C4Diagram, id: string, name: string): C4Diagram {
  return changeC4Element(diagram, id, { name: name.trim() || undefined });
}

/** The selected elements that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = ({ elements }: C4Diagram, ids: readonly string[]): readonly string[] =>
  arrangeableIn(elements, ids);

export const alignElements = (
  diagram: C4Diagram,
  ids: readonly string[],
  alignment: Alignment,
): C4Diagram => alignC4Elements(diagram, ids, alignment, rectsOf);

export const distributeElements = (
  diagram: C4Diagram,
  ids: readonly string[],
  axis: Axis,
): C4Diagram => distributeC4Elements(diagram, ids, axis, rectsOf);

/** Choosing what holds already is no change. */
export function setDirection(diagram: C4Diagram, direction: Direction): C4Diagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setC4Direction(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: C4Diagram, spacing: Spacing): C4Diagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setC4Spacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an element has a given position. */
export const isArranged = ({ elements }: C4Diagram): boolean => elements.some((e) => e.position);
