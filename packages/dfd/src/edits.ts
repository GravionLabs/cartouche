// The changes of a data flow diagram as pure functions. Each returns a new diagram and leaves its
// input unchanged; when nothing changes, e.g. for an unknown id, it returns the diagram it got. An
// added element or flow is the last of its list. None makes a diagram that the reader refuses, or a
// new error among the findings: a diagram that has such a mistake can still be edited and repaired.

import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  type Point,
  type Rect,
  type Spacing,
  annotationIds,
} from '@gravionlabs/cartouche-format';
import {
  allowedNestedParents,
  arrangedNested,
  changed as changedFields,
  type FieldRules,
  freeId,
  movedNested,
  sameItems,
  slug,
  withoutElement,
  withoutPositionsOfHolding,
  withParent,
} from '@gravionlabs/cartouche-format/nested-edits';
import type { DataFlow, DataFlowDiagram, DataFlowElement } from './model';
import { holdsElements, mayFlow } from './rules';

/** An element to add; it is a process if no type is said. */
export type NewDataFlowElement = Omit<DataFlowElement, 'id' | 'type'> & {
  readonly type?: DataFlowElement['type'];
};
export type NewDataFlow = Omit<DataFlow, 'id'>;

/**
 * Fields to set; a field set to `undefined` is removed, unless the element needs it. An element is
 * moved with `moveDataFlowElement` and put into another with `setDataFlowParent`.
 */
export type DataFlowElementChanges = {
  readonly [K in Exclude<keyof NewDataFlowElement, 'position' | 'parent'>]?:
    | NewDataFlowElement[K]
    | undefined;
};
export type DataFlowChanges = {
  readonly [K in keyof NewDataFlow]?: NewDataFlow[K] | undefined;
};

/** Where each element is drawn, by its id; the layout of a diagram. */
export type DataFlowLayout = (diagram: DataFlowDiagram) => ReadonlyMap<string, Rect>;

/** An element needs a name. A parent has to be a boundary; it loses its position. */
export function addDataFlowElement(
  diagram: DataFlowDiagram,
  fields: NewDataFlowElement,
): DataFlowDiagram {
  const type = fields.type ?? 'process';
  const { name, parent } = fields;
  if (!name || (parent && !diagram.elements.some((e) => e.id === parent && holds(e)))) {
    return diagram;
  }
  const id = newId(diagram, slug(name) || type);
  const added = changed<DataFlowElement>({ id, type, name }, { ...fields, type });
  return withElements(diagram, withoutPositionsOfHolding([...diagram.elements, added], holds));
}

/**
 * A new name keeps the id; a change that would remove it keeps the name. A boundary that holds
 * something keeps its type. A change to a boundary drops the flows of the element.
 */
export function changeDataFlowElement(
  diagram: DataFlowDiagram,
  id: string,
  changes: DataFlowElementChanges,
): DataFlowDiagram {
  const element = diagram.elements.find((e) => e.id === id);
  if (!element) return diagram;
  const type = changes.type || element.type;
  if (type !== element.type && holds(element) && diagram.elements.some((e) => e.parent === id)) {
    return diagram;
  }
  const next = changed(element, changes);
  if (next === element) return diagram;
  const elements = diagram.elements.map((e) => (e === element ? next : e));
  if (type === element.type) return { ...diagram, elements };
  const flows = mayFlow(element.type) && !mayFlow(type) ? flowsWithout(diagram, id) : diagram.flows;
  return { ...diagram, elements: withoutPositionsOfHolding(elements, holds), flows };
}

/**
 * Moves the element and those in it by the offset `by`. A boundary that others lie in has no
 * position of its own, so only theirs change. `places` says where elements without a position are
 * drawn; one that is neither there nor has a position stays with the automatic layout.
 */
export function moveDataFlowElement(
  diagram: DataFlowDiagram,
  id: string,
  by: Point,
  places: ReadonlyMap<string, Point> = new Map(),
): DataFlowDiagram {
  return withElements(diagram, movedNested(diagram.elements, holds, id, by, places));
}

/**
 * Puts the elements into a boundary, or with `undefined` out of the one they lie in. Their positions
 * stay. One that lies in another of them stays in it. Nothing changes unless the parent is a
 * boundary that is none of them and lies in none of them.
 */
export function setDataFlowParent(
  diagram: DataFlowDiagram,
  ids: string | readonly string[],
  parent: string | undefined,
): DataFlowDiagram {
  return withElements(diagram, withParent(diagram.elements, holds, ids, parent));
}

/** The boundaries that `setDataFlowParent` accepts as the parent of these elements, in their order. */
export function allowedDataFlowParents(
  diagram: DataFlowDiagram,
  ids: string | readonly string[],
): readonly DataFlowElement[] {
  return allowedNestedParents(diagram.elements, holds, ids);
}

/**
 * Brings two or more elements to the left, right, top or bottom edge of the outermost of them, or to
 * the middle between these edges. They have to lie in the same boundary, or all in none.
 */
export function alignDataFlowElements(
  diagram: DataFlowDiagram,
  ids: readonly string[],
  alignment: Alignment,
  layout: DataFlowLayout,
): DataFlowDiagram {
  const draw = () => layout(diagram);
  return withElements(
    diagram,
    arrangedNested(diagram.elements, holds, ids, 2, draw, (rects) =>
      alignedPlaces(rects, alignment),
    ),
  );
}

/** Spreads three or more elements between the outermost edges, with the same gap in between. */
export function distributeDataFlowElements(
  diagram: DataFlowDiagram,
  ids: readonly string[],
  axis: Axis,
  layout: DataFlowLayout,
): DataFlowDiagram {
  const draw = () => layout(diagram);
  return withElements(
    diagram,
    arrangedNested(diagram.elements, holds, ids, 3, draw, (rects) =>
      distributedPlaces(rects, axis),
    ),
  );
}

/** Removes the element and its flows; what lies in it moves to its parent. */
export function removeDataFlowElement(diagram: DataFlowDiagram, id: string): DataFlowDiagram {
  const elements = withoutElement(diagram.elements, holds, id);
  if (elements === diagram.elements) return diagram;
  return { ...diagram, elements, flows: flowsWithout(diagram, id) };
}

/** Both ends have to be elements of the diagram and no boundaries. */
export function addDataFlow(diagram: DataFlowDiagram, fields: NewDataFlow): DataFlowDiagram {
  const { from, to } = fields;
  const source = diagram.elements.find((e) => e.id === from);
  const target = diagram.elements.find((e) => e.id === to);
  if (!source || !target || !mayFlow(source.type) || !mayFlow(target.type)) return diagram;
  const name = [source, target].map((e) => slug(e.name) || e.type).join('-');
  const added = changed<DataFlow>({ id: newId(diagram, name), from, to }, fields);
  return { ...diagram, flows: [...diagram.flows, added] };
}

/**
 * A new end has to exist and be no boundary. An end that was wrong may stay so, to repair one end
 * after the other.
 */
export function changeDataFlow(
  diagram: DataFlowDiagram,
  id: string,
  changes: DataFlowChanges,
): DataFlowDiagram {
  const flow = diagram.flows.find((f) => f.id === id);
  if (!flow) return diagram;
  const next = changed(flow, changes);
  if (next === flow) return diagram;
  for (const end of ['from', 'to'] as const) {
    if (next[end] === flow[end]) continue;
    const element = diagram.elements.find((e) => e.id === next[end]);
    if (!element || !mayFlow(element.type)) return diagram;
  }
  return { ...diagram, flows: diagram.flows.map((f) => (f === flow ? next : f)) };
}

export function removeDataFlow(diagram: DataFlowDiagram, id: string): DataFlowDiagram {
  const flows = diagram.flows.filter((f) => f.id !== id);
  return flows.length === diagram.flows.length ? diagram : { ...diagram, flows };
}

/** Leaves the place of every element to the automatic layout. */
export function clearDataFlowPositions(diagram: DataFlowDiagram): DataFlowDiagram {
  const elements = diagram.elements.map((e) => changed(e, { position: undefined }));
  return sameItems(elements, diagram.elements) ? diagram : { ...diagram, elements };
}

/** `undefined` unsets the direction. */
export function setDataFlowDirection(
  diagram: DataFlowDiagram,
  direction: Direction | undefined,
): DataFlowDiagram {
  return changed(diagram, { direction });
}

/** `undefined` unsets the spacing. */
export function setDataFlowSpacing(
  diagram: DataFlowDiagram,
  spacing: Spacing | undefined,
): DataFlowDiagram {
  return changed(diagram, { spacing });
}

/** Without these the reader refuses the file. */
const RULES: FieldRules = { required: ['type', 'name', 'from', 'to'] };

const changed = <T extends object>(element: T, changes: object): T =>
  changedFields(element, changes, RULES);

const holds = (element: DataFlowElement): boolean => holdsElements(element.type);

const withElements = (
  diagram: DataFlowDiagram,
  elements: readonly DataFlowElement[],
): DataFlowDiagram => (elements === diagram.elements ? diagram : { ...diagram, elements });

/** The flows that do not touch the element; the list itself when none does. */
function flowsWithout({ flows }: DataFlowDiagram, id: string): readonly DataFlow[] {
  const kept = flows.filter((f) => f.from !== id && f.to !== id);
  return sameItems(kept, flows) ? flows : kept;
}

/**
 * An id no element or flow has. Ids that are only referred to are taken too, so that a new element
 * does not silently repair a dangling reference.
 */
function newId(diagram: DataFlowDiagram, base: string): string {
  const { elements, flows } = diagram;
  return freeId(
    base,
    new Set([
      ...[...elements, ...flows].map(({ id }) => id),
      ...elements.map((e) => e.parent),
      ...flows.flatMap(({ from, to }) => [from, to]),
      ...annotationIds(diagram),
    ]),
  );
}
