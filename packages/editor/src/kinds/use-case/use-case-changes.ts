// What the gestures on the canvas do to a use case diagram; each is one call of
// `DocumentStore.apply`.
import {
  addUseCaseElement,
  addUseCaseRelation,
  changeUseCaseElement,
  changeUseCaseRelation,
  inSystems,
  layoutUseCaseDiagram,
  removeUseCaseElement,
  removeUseCaseRelation,
  setUseCaseDirection,
  setUseCaseSpacing,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseElementType,
  type UseCaseRelationKind,
} from '@gravionlabs/cartouche-uml';
import type { Direction, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import { movedElements } from '../nested-changes';
import { elementName, TYPE_TEXTS } from './use-case-texts';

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

/**
 * What a line drawn between two elements becomes: the ends in the direction of the file and the
 * kinds that fit them, of which one is asked for if `asks`; or why there is none.
 */
export type DrawnLine =
  | {
      readonly from: UseCaseElement;
      readonly to: UseCaseElement;
      readonly kinds: readonly UseCaseRelationKind[];
      readonly asks: boolean;
    }
  | { readonly refused: string };

/**
 * An association leads from the actor, in whichever direction it was drawn; every other line leads
 * as it was drawn. Between two use cases the kind is asked for, also where only one is left.
 */
export function drawnLine(
  diagram: UseCaseDiagram,
  { sourceId, targetId }: CanvasLink,
): DrawnLine | undefined {
  const source = diagram.elements.find((e) => e.id === sourceId);
  const target = diagram.elements.find((e) => e.id === targetId);
  if (!source || !target) return undefined;
  const turned = source.type === 'use-case' && target.type === 'actor';
  const [from, to] = turned ? [target, source] : [source, target];
  const kinds = USE_CASE_RELATION_KINDS.filter(
    (kind) => relate(diagram, { kind, from: from.id, to: to.id }).id !== undefined,
  );
  if (kinds.length > 0) {
    return { from, to, kinds, asks: from.type === 'use-case' && to.type === 'use-case' };
  }
  const ends = `${elementName(source)} and ${elementName(target)}`;
  const why =
    source.type === 'system' || target.type === 'system'
      ? `No relation between ${ends}: a system has no relations`
      : source === target
        ? `${elementName(source)} cannot be related to itself`
        : `No relation between ${ends}: the generalizations would run in a circle`;
  return { refused: why };
}

/** A new relation; without an `id` where the diagram does not accept it. */
export function relate(
  diagram: UseCaseDiagram,
  { from, to, kind }: { from: string; to: string; kind: UseCaseRelationKind },
): { diagram: UseCaseDiagram; id?: string } {
  const next = addUseCaseRelation(diagram, { kind, from, to });
  return next === diagram ? { diagram } : { diagram: next, id: next.relations.at(-1)?.id };
}

/** A relation whose end was dragged elsewhere; nothing changes where its kind does not allow it. */
export function moveRelationEnd(
  diagram: UseCaseDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): UseCaseDiagram {
  return changeUseCaseRelation(diagram, id, { from: sourceId, to: targetId });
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
