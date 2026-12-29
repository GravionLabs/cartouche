// What the gestures on the canvas do to a use case diagram; each is one call of
// `DocumentStore.apply`.
import {
  addUseCaseElement,
  addUseCaseRelation,
  changeUseCaseElement,
  changeUseCaseRelation,
  inSystems,
  layoutUseCaseDiagram,
  mayLieInUseCaseDiagram,
  moveUseCaseElement,
  removeUseCaseElement,
  removeUseCaseRelation,
  setUseCaseDirection,
  setUseCaseParent,
  setUseCaseSpacing,
  SYSTEM_PADDING,
  USE_CASE_RELATION_KINDS,
  type UseCaseDiagram,
  type UseCaseElement,
  type UseCaseElementType,
  type UseCaseRelationKind,
  useCaseSize,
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
import { elementName, TYPE_TEXTS } from './use-case-texts';

/**
 * How systems hold use cases. The elements are as they are drawn: a `parent` the format does not
 * mean puts nothing anywhere, and stays in the file.
 */
export const USE_CASE_NESTING: NestedKind<UseCaseDiagram, UseCaseElement> = {
  elements: ({ elements }) => inSystems(elements),
  withElements: withPositions,
  rects: (diagram) => layoutUseCaseDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  mayHold: (parent, element) => mayLieInUseCaseDiagram(element.type, parent.type),
  setParent: setUseCaseParent,
  move: (diagram, id, by) => moveUseCaseElement(diagram, id, by),
  firstPlace: (parent) => ({
    x: SYSTEM_PADDING,
    y: useCaseSize(parent, true).height + SYSTEM_PADDING,
  }),
  nameOf: elementName,
};

/** Takes over the positions; the diagram itself when none differs. */
function withPositions(diagram: UseCaseDiagram, placed: readonly UseCaseElement[]): UseCaseDiagram {
  let differs = false;
  const elements = diagram.elements.map((element, i) => {
    const { position } = placed[i]!;
    const was = element.position;
    if (!position || (was && was.x === position.x && was.y === position.y)) return element;
    differs = true;
    return { ...element, position };
  });
  return differs ? { ...diagram, elements } : diagram;
}

/** Stores where elements were moved to, a system with the use cases in it. */
export const moveElements = (
  diagram: UseCaseDiagram,
  moves: readonly CanvasMove[],
): UseCaseDiagram => movedInDiagram(USE_CASE_NESTING, diagram, moves);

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
    return {
      from,
      to,
      kinds,
      asks: from.type === 'use-case' && to.type === 'use-case',
    };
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
  parent?: string,
): { diagram: UseCaseDiagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]} ${n}`;
  const next = addUseCaseElement(diagram, {
    type,
    name,
    ...(parent === undefined ? {} : { parent }),
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/**
 * What may follow an element where a line was let go: a system is only there to hold use cases, and
 * has no relations.
 */
export const USE_CASE_NEXT: NextRules<
  UseCaseDiagram,
  UseCaseElement,
  Exclude<UseCaseElementType, 'system'>,
  UseCaseRelationKind
> = {
  nesting: USE_CASE_NESTING,
  types: ['use-case', 'actor'],
  typeOf: ({ type }) => type,
  add: (diagram, type) => addNewElement(diagram, type),
  ends: drawnLine,
  relate,
  isGroup: ({ type }) => type === 'system',
  refusal: ({ type }) => (type === 'system' ? 'a system has no relations' : undefined),
};

/** A new use case beside another element; see {@link addedBeside}. */
export const addUseCaseBeside = (
  diagram: UseCaseDiagram,
  beside: string,
): { diagram: UseCaseDiagram; id?: string } =>
  addedBeside(USE_CASE_NESTING, diagram, beside, (next, parent) =>
    addNewElement(next, 'use-case', parent),
  );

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

/** The selected elements that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = (
  { elements }: UseCaseDiagram,
  ids: readonly string[],
): readonly string[] => arrangeableIn(inSystems(elements), ids);

export function alignElements(
  diagram: UseCaseDiagram,
  ids: readonly string[],
  alignment: Alignment,
): UseCaseDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeElements(
  diagram: UseCaseDiagram,
  ids: readonly string[],
  axis: Axis,
): UseCaseDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: UseCaseDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): UseCaseDiagram {
  const { elements } = layoutUseCaseDiagram(diagram);
  return moveElements(
    diagram,
    arrangingMoves(inSystems(diagram.elements), elements, ids, least, places),
  );
}

/**
 * The relation under another label, without the space around it; an empty one removes it. The label
 * as it is changes nothing.
 */
export function changeLabel(diagram: UseCaseDiagram, id: string, label: string): UseCaseDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || label === (relation.label ?? '')) return diagram;
  return changeUseCaseRelation(diagram, id, { label: label.trim() });
}
