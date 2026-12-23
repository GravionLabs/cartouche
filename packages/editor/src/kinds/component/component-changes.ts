// What the gestures on the canvas do to a component diagram; each is one call of
// `DocumentStore.apply`.
import {
  addComponentElement,
  changeComponentElement,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentElementType,
  layoutComponentDiagram,
  removeComponentElement,
  removeComponentRelation,
  setComponentDirection,
  setComponentSpacing,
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
import type { CanvasMove } from '../../canvas/canvas-model';
import { arrangeableIn, arrangingMoves, movedElements } from '../nested-changes';
import { TYPE_TEXTS } from './component-texts';

/** Stores where elements were moved to, with those inside them; see {@link movedElements}. */
export function moveElements(
  diagram: ComponentDiagram,
  moves: readonly CanvasMove[],
): ComponentDiagram {
  const { elements } = layoutComponentDiagram(diagram);
  const moved = movedElements(diagram.elements, elements, moves);
  return moved === diagram.elements ? diagram : { ...diagram, elements: moved };
}

/** Removes the relations, and the elements with those inside and all their relations. */
export function removeElements(
  diagram: ComponentDiagram,
  ids: readonly string[],
): ComponentDiagram {
  return ids.reduce(
    (next, id) => removeComponentRelation(removeComponentElement(next, id), id),
    diagram,
  );
}

/** A new element with a name no element has. */
export function addNewElement(
  diagram: ComponentDiagram,
  type: ComponentElementType = 'component',
): { diagram: ComponentDiagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]}${n}`;
  const next = addComponentElement(diagram, { type, name });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/** Nothing changes for an empty name. */
export function renameElement(
  diagram: ComponentDiagram,
  id: string,
  name: string,
): ComponentDiagram {
  return changeComponentElement(diagram, id, { name: name.trim() || undefined });
}

/** The selected elements that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = (
  { elements }: ComponentDiagram,
  ids: readonly string[],
): readonly string[] => arrangeableIn(elements, ids);

export function alignElements(
  diagram: ComponentDiagram,
  ids: readonly string[],
  alignment: Alignment,
): ComponentDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeElements(
  diagram: ComponentDiagram,
  ids: readonly string[],
  axis: Axis,
): ComponentDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: ComponentDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): ComponentDiagram {
  const { elements } = layoutComponentDiagram(diagram);
  return moveElements(diagram, arrangingMoves(diagram.elements, elements, ids, least, places));
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: ComponentDiagram, direction: Direction): ComponentDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setComponentDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ComponentDiagram, spacing: Spacing): ComponentDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setComponentSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an element has a given position. */
export const isArranged = ({ elements }: ComponentDiagram): boolean =>
  elements.some((e: ComponentElement) => e.position);
