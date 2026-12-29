// What the gestures on the canvas do to a component diagram; each is one call of
// `DocumentStore.apply`.
import {
  addComponentElement,
  addComponentRelation,
  changeComponentElement,
  changeComponentRelation,
  COMPONENT_RELATION_KINDS,
  type ComponentDiagram,
  type ComponentElement,
  type ComponentElementType,
  type ComponentRelationKind,
  fitsRelationEnd,
  COMPONENT_PADDING,
  componentSize,
  layoutComponentDiagram,
  mayLieIn,
  moveComponentElement,
  removeComponentElement,
  removeComponentRelation,
  setComponentDirection,
  setComponentParent,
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
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import {
  addedBeside,
  arrangeableIn,
  arrangingMoves,
  movedInDiagram,
  type NestedKind,
} from '../nested-changes';
import type { NextRules } from '../next-changes';
import { elementName, TYPE_TEXTS } from './component-texts';

/** How components and packages hold elements. */
export const COMPONENT_NESTING: NestedKind<ComponentDiagram, ComponentElement> = {
  elements: ({ elements }) => elements,
  withElements: (diagram, elements) => ({ ...diagram, elements }),
  rects: (diagram) => layoutComponentDiagram(diagram).elements,
  spacing: ({ spacing }) => spacing,
  mayHold: (parent, element) => mayLieIn(element.type, parent.type),
  setParent: setComponentParent,
  move: (diagram, id, by) => moveComponentElement(diagram, id, by),
  firstPlace: (parent) => ({
    x: COMPONENT_PADDING,
    y: componentSize(parent, true).height + COMPONENT_PADDING,
  }),
  nameOf: elementName,
};

/** Stores where elements were moved to, with those inside them. */
export const moveElements = (
  diagram: ComponentDiagram,
  moves: readonly CanvasMove[],
): ComponentDiagram => movedInDiagram(COMPONENT_NESTING, diagram, moves);

/**
 * What a drawn line can become: the ends in the direction of the file and the kinds that fit them,
 * or why there is none.
 */
export type DrawnLine =
  | {
      readonly from: ComponentElement;
      readonly to: ComponentElement;
      readonly kinds: readonly ComponentRelationKind[];
    }
  | { readonly refused: string };

/** A line to a component from an interface is the same as one the other way round. */
export function drawnLine(
  { elements }: ComponentDiagram,
  { sourceId, targetId }: CanvasLink,
): DrawnLine | undefined {
  const source = elements.find((e) => e.id === sourceId);
  const target = elements.find((e) => e.id === targetId);
  if (!source || !target) return undefined;
  const fitting = (from: ComponentElement, to: ComponentElement) =>
    COMPONENT_RELATION_KINDS.filter(
      (kind) => fitsRelationEnd(kind, 'from', from.type) && fitsRelationEnd(kind, 'to', to.type),
    );
  const [from, to] = fitting(source, target).length > 0 ? [source, target] : [target, source];
  const kinds = fitting(from, to);
  if (from === to && kinds.includes('depends-on')) {
    return { refused: `${elementName(from)} cannot depend on itself` };
  }
  if (kinds.length > 0) return { from, to, kinds };
  const why =
    source.type === 'interface' && target.type === 'interface'
      ? 'two interfaces cannot be related'
      : 'a package neither provides nor requires an interface';
  return {
    refused: `No relation between ${elementName(source)} and ${elementName(target)}: ${why}`,
  };
}

export function relate(
  diagram: ComponentDiagram,
  { from, to, kind }: { from: string; to: string; kind: ComponentRelationKind },
): { diagram: ComponentDiagram; id?: string } {
  const next = addComponentRelation(diagram, { kind, from, to });
  return next === diagram ? { diagram } : { diagram: next, id: next.relations.at(-1)?.id };
}

/** A relation whose end was dragged elsewhere; nothing changes where its kind does not allow it. */
export function moveRelationEnd(
  diagram: ComponentDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ComponentDiagram {
  return changeComponentRelation(diagram, id, { from: sourceId, to: targetId });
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
  parent?: string,
): { diagram: ComponentDiagram; id?: string } {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]}${n}`;
  const next = addComponentElement(diagram, {
    type,
    name,
    ...(parent === undefined ? {} : { parent }),
  });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/** What may follow an element where a line was let go: a package is only there to hold others. */
export const COMPONENT_NEXT: NextRules<
  ComponentDiagram,
  ComponentElement,
  Exclude<ComponentElementType, 'package'>,
  ComponentRelationKind
> = {
  nesting: COMPONENT_NESTING,
  types: ['component', 'interface'],
  typeOf: ({ type }) => type,
  add: (diagram, type) => addNewElement(diagram, type),
  ends: (diagram, link) => {
    const line = drawnLine(diagram, link);
    return line && 'kinds' in line ? { ...line, asks: line.kinds.length > 1 } : line;
  },
  relate,
};

/** A new component beside another element; see {@link addedBeside}. */
export const addComponentBeside = (
  diagram: ComponentDiagram,
  beside: string,
): { diagram: ComponentDiagram; id?: string } =>
  addedBeside(COMPONENT_NESTING, diagram, beside, (next, parent) =>
    addNewElement(next, 'component', parent),
  );

/** Nothing changes for an empty name. */
export function renameElement(
  diagram: ComponentDiagram,
  id: string,
  name: string,
): ComponentDiagram {
  return changeComponentElement(diagram, id, {
    name: name.trim() || undefined,
  });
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

/**
 * The relation under another label, without the space around it; an empty one removes it. The label
 * as it is changes nothing.
 */
export function changeLabel(
  diagram: ComponentDiagram,
  id: string,
  label: string,
): ComponentDiagram {
  const relation = diagram.relations.find((r) => r.id === id);
  if (!relation || label === (relation.label ?? '')) return diagram;
  return changeComponentRelation(diagram, id, { label: label.trim() });
}
