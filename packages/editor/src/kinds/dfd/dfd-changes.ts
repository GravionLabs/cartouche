// What the gestures on the canvas do to a data flow diagram; each is one call of `DocumentStore.apply`.
import {
  addDataFlow,
  addDataFlowElement,
  alignDataFlowElements,
  allowedDataFlowParents,
  changeDataFlow,
  changeDataFlowElement,
  crossingsOf,
  type DataFlowChanges,
  type DataFlowElementChanges,
  DATA_FLOW_PADDING,
  type DataFlowDiagram,
  type DataFlowElement,
  type DataFlowElementType,
  dataFlowSize,
  distributeDataFlowElements,
  holdsElements,
  inBoundaries,
  layoutDataFlowDiagram,
  moveDataFlowElement,
  removeDataFlow,
  removeDataFlowElement,
  setDataFlowDirection,
  setDataFlowParent,
  setDataFlowSpacing,
} from '@gravionlabs/cartouche-dfd';
import type { Alignment, Axis, Direction, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import {
  addedBeside,
  addedUnder,
  arrangeableIn,
  insertedAt,
  movedInDiagram,
  type NestedKind,
} from '../nested-changes';
import type { NextRules } from '../next-changes';
import { elementName, TYPE_TEXTS } from './dfd-texts';

const rectsOf = (diagram: DataFlowDiagram) => layoutDataFlowDiagram(diagram).elements;

/**
 * How boundaries hold elements. As in the drawing, a `parent` that is no boundary holds nothing; the
 * document keeps it.
 */
export const DFD_NESTING: NestedKind<DataFlowDiagram, DataFlowElement> = {
  elements: ({ elements }) => inBoundaries(elements),
  withElements: withPositions,
  rects: rectsOf,
  spacing: ({ spacing }) => spacing,
  mayHold: (parent) => holdsElements(parent.type),
  // By the stored parents, which `setDataFlowParent` goes by, also those that are not shown.
  allowedParents: allowedDataFlowParents,
  setParent: setDataFlowParent,
  move: (diagram, id, by) => moveDataFlowElement(diagram, id, by),
  firstPlace: (parent) => ({
    x: DATA_FLOW_PADDING,
    y: dataFlowSize(parent, true).height + DATA_FLOW_PADDING,
  }),
  nameOf: elementName,
};

/** The diagram with the positions of `placed`, its own elements in their order; else as it is. */
function withPositions(
  diagram: DataFlowDiagram,
  placed: readonly DataFlowElement[],
): DataFlowDiagram {
  let differs = false;
  const elements = diagram.elements.map((element, index) => {
    const { position } = placed[index]!;
    if (!position || position === element.position) return element;
    differs = true;
    return { ...element, position };
  });
  return differs ? { ...diagram, elements } : diagram;
}

/**
 * Stores where elements were moved to without a pointer, with those inside them. Each stays in its
 * boundary, which grows or shrinks with it.
 */
export const moveElements = (
  diagram: DataFlowDiagram,
  moves: readonly CanvasMove[],
): DataFlowDiagram => movedInDiagram(DFD_NESTING, diagram, moves);

/** Removes elements with their flows, and flows; what lies in a removed boundary goes one level up. */
export function removeElements(diagram: DataFlowDiagram, ids: readonly string[]): DataFlowDiagram {
  return ids.reduce((next, id) => removeDataFlow(removeDataFlowElement(next, id), id), diagram);
}

type Added = { diagram: DataFlowDiagram; id?: string };

/** A new element with a name no element has. */
export function addNewElement(
  diagram: DataFlowDiagram,
  type: DataFlowElementType = 'process',
  parent?: string,
): Added {
  const names = new Set(diagram.elements.map((e) => e.name));
  let name = TYPE_TEXTS[type];
  for (let n = 2; names.has(name); n++) name = `${TYPE_TEXTS[type]} ${n}`;
  const next = addDataFlowElement(diagram, { type, name, ...(parent ? { parent } : {}) });
  return next === diagram ? { diagram } : { diagram: next, id: next.elements.at(-1)?.id };
}

/** A new element at a point, in the boundary there; see {@link addedUnder}. */
export const addElementAt = (
  diagram: DataFlowDiagram,
  type: DataFlowElementType,
  place: Parameters<typeof addedUnder>[2],
): Added => addedUnder(DFD_NESTING, diagram, place, (next) => addNewElement(next, type));

/** A new element of the same type beside another one; see {@link addedBeside}. */
export function addElementBeside(diagram: DataFlowDiagram, beside: string): Added {
  const type = diagram.elements.find((e) => e.id === beside)?.type;
  if (!type) return { diagram };
  return addedBeside(DFD_NESTING, diagram, beside, (next, parent) =>
    addNewElement(next, type, parent),
  );
}

/**
 * A flow from one element to another; nothing changes where one is a boundary or both are the same.
 */
export function relate(diagram: DataFlowDiagram, { sourceId, targetId }: CanvasLink): Added {
  if (sourceId === targetId) return { diagram };
  const next = addDataFlow(diagram, { from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.flows.at(-1)?.id };
}

/** A flow whose end was dragged elsewhere; not to a boundary, nor to its other end. */
export function moveFlowEnd(
  diagram: DataFlowDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): DataFlowDiagram {
  if (sourceId === targetId) return diagram;
  return changeDataFlow(diagram, id, { from: sourceId, to: targetId });
}

/** An empty text removes it. */
export function setFlowText(diagram: DataFlowDiagram, id: string, text: string): DataFlowDiagram {
  return changeDataFlow(diagram, id, { text: text.trim() || undefined });
}

/** The types that are an end of a flow, the usual one first. */
export const FLOW_END_TYPES = ['process', 'store', 'external'] as const;
export type FlowEndType = (typeof FLOW_END_TYPES)[number];

/**
 * What may follow an element where a line was let go, also inside a boundary. A process is chosen
 * already, as a flow needs a process at one end.
 */
export const DFD_NEXT: NextRules<DataFlowDiagram, DataFlowElement, FlowEndType, 'flow'> = {
  nesting: DFD_NESTING,
  types: FLOW_END_TYPES,
  usual: 'process',
  intoGroup: true,
  typeOf: ({ type }) => type,
  add: (diagram, type) => addNewElement(diagram, type),
  ends: (diagram, link) => {
    const from = diagram.elements.find((e) => e.id === link.sourceId);
    const to = diagram.elements.find((e) => e.id === link.targetId);
    if (!from || !to || relate(diagram, link).id === undefined) return undefined;
    return { from, to, kinds: ['flow'], asks: false };
  },
  relate: (diagram, { from, to }) => relate(diagram, { sourceId: from, targetId: to }),
};

/**
 * The next element after another one and in its boundary, with the flow to it. It lies ahead in the
 * direction of the diagram; see {@link addedBeside}.
 */
export function addNextElement(
  diagram: DataFlowDiagram,
  sourceId: string,
  type: FlowEndType,
): Added {
  return addedBeside(
    DFD_NESTING,
    diagram,
    sourceId,
    (next, parent) => {
      const { diagram: added, id } = addNewElement(next, type, parent);
      if (id === undefined) return { diagram: next };
      const related = relate(added, { sourceId, targetId: id });
      return related.id === undefined ? { diagram: next } : { diagram: related.diagram, id };
    },
    diagram.direction ?? 'top-bottom',
  );
}

/**
 * A new element in the middle of a flow: the flow, with its text and protocol, now ends at it, and a
 * second one leads on to where it ended. See {@link insertedAt}.
 */
export function insertElement(
  diagram: DataFlowDiagram,
  flowId: string,
  { type, at, gap }: { type: FlowEndType; at: CanvasMove['position']; gap?: number },
): Added {
  const flow = diagram.flows.find((f) => f.id === flowId);
  if (!flow) return { diagram };
  return insertedAt(
    DFD_NESTING,
    diagram,
    { ends: [flow.from, flow.to], at, gap },
    (next, parent) => {
      const { diagram: added, id } = addNewElement(next, type, parent);
      if (id === undefined) return { diagram: next };
      const led = changeDataFlow(added, flowId, { to: id });
      const on = relate(led, { sourceId: id, targetId: flow.to });
      return led === added || on.id === undefined ? { diagram: next } : { diagram: on.diagram, id };
    },
  );
}

/** Whether a flow begins or ends at the element. */
export const hasFlow = ({ flows }: DataFlowDiagram, id: string): boolean =>
  flows.some(({ from, to }) => from === id || to === id);

/** A boundary with something in it keeps its type. */
export const keepsType = ({ elements }: DataFlowDiagram, { id, type }: DataFlowElement): boolean =>
  holdsElements(type) && elements.some((e) => e.parent === id);

/** Nothing changes for a type the element cannot get; a boundary drops the flows of the element. */
export const changeElement = (
  diagram: DataFlowDiagram,
  id: string,
  changes: DataFlowElementChanges,
): DataFlowDiagram => changeDataFlowElement(diagram, id, changes);

/** Nothing changes for an end that is no element or a boundary. */
export const changeFlow = (
  diagram: DataFlowDiagram,
  id: string,
  changes: DataFlowChanges,
): DataFlowDiagram => changeDataFlow(diagram, id, changes);

/** The trust boundaries a flow crosses, in the order the data passes them. */
export const crossedBy = (diagram: DataFlowDiagram, id: string): readonly DataFlowElement[] =>
  crossingsOf(diagram).get(id) ?? [];

/** Nothing changes for an empty name. */
export function renameElement(diagram: DataFlowDiagram, id: string, name: string): DataFlowDiagram {
  return changeDataFlowElement(diagram, id, { name: name.trim() || undefined });
}

/** The selected elements that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = (diagram: DataFlowDiagram, ids: readonly string[]): readonly string[] =>
  arrangeableIn(DFD_NESTING.elements(diagram), ids);

export const alignElements = (
  diagram: DataFlowDiagram,
  ids: readonly string[],
  alignment: Alignment,
): DataFlowDiagram => alignDataFlowElements(diagram, ids, alignment, rectsOf);

export const distributeElements = (
  diagram: DataFlowDiagram,
  ids: readonly string[],
  axis: Axis,
): DataFlowDiagram => distributeDataFlowElements(diagram, ids, axis, rectsOf);

/** Choosing what holds already is no change. */
export function setDirection(diagram: DataFlowDiagram, direction: Direction): DataFlowDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setDataFlowDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: DataFlowDiagram, spacing: Spacing): DataFlowDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setDataFlowSpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether an element has a given position. */
export const isArranged = ({ elements }: DataFlowDiagram): boolean =>
  elements.some((e) => e.position);
