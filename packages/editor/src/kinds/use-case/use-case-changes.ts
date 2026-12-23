// What the gestures on the canvas do to a use case diagram; each is one call of
// `DocumentStore.apply`.
import {
  addUseCaseElement,
  changeUseCaseElement,
  inSystems,
  layoutUseCaseDiagram,
  removeUseCaseElement,
  removeUseCaseRelation,
  setUseCaseDirection,
  setUseCaseSpacing,
  type UseCaseDiagram,
  type UseCaseElementType,
} from '@gravionlabs/cartouche-uml';
import type { Direction, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasMove } from '../../canvas/canvas-model';
import { movedElements } from '../nested-changes';
import { TYPE_TEXTS } from './use-case-texts';

/** Stores where elements were moved to, a system with the use cases in it. */
export function moveElements(
  diagram: UseCaseDiagram,
  moves: readonly CanvasMove[],
): UseCaseDiagram {
  // What lies where is as it is drawn; a `parent` the format does not mean stays in the file.
  const drawn = inSystems(diagram.elements);
  const moved = movedElements(drawn, layoutUseCaseDiagram(diagram).elements, moves);
  if (moved === drawn) return diagram;
  const elements = diagram.elements.map((element, i) =>
    moved[i] === drawn[i] ? element : { ...element, position: moved[i]!.position! },
  );
  return { ...diagram, elements };
}

/** Removes the relations, and the elements with the use cases in them and all their relations. */
export function removeElements(diagram: UseCaseDiagram, ids: readonly string[]): UseCaseDiagram {
  return ids.reduce(
    (next, id) => removeUseCaseRelation(removeUseCaseElement(next, id), id),
    diagram,
  );
}

/** A new element with a name no element has. */
export function addNewElement(
  diagram: UseCaseDiagram,
  type: UseCaseElementType = 'use-case',
): { diagram: UseCaseDiagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]} ${n}`;
  const next = addUseCaseElement(diagram, { type, name });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/** Nothing changes for an empty name. */
export function renameElement(diagram: UseCaseDiagram, id: string, name: string): UseCaseDiagram {
  return changeUseCaseElement(diagram, id, { name: name.trim() || undefined });
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: UseCaseDiagram, direction: Direction): UseCaseDiagram {
  return direction === (diagram.direction ?? 'left-right')
    ? diagram
    : setUseCaseDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: UseCaseDiagram, spacing: Spacing): UseCaseDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setUseCaseSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an element has a given position. */
export const isArranged = ({ elements }: UseCaseDiagram): boolean =>
  elements.some((e) => e.position);
