// What the gestures on the canvas do to a flowchart; each is one call of `DocumentStore.apply`.
import {
  addFlowchartLine,
  addFlowchartNode,
  alignFlowchartNodes,
  allowedFlowchartParents,
  changeFlowchartLine,
  changeFlowchartNode,
  distributeFlowchartNodes,
  type Flowchart,
  FLOWCHART_PADDING,
  type FlowchartLineChanges,
  type FlowchartNodeChanges,
  groupFlowchartNodes,
  type FlowchartNode,
  type FlowchartShape,
  flowchartSize,
  layoutFlowchart,
  moveFlowchartNode,
  removeFlowchartLine,
  removeFlowchartNode,
  shapeOf,
  setFlowchartDirection,
  setFlowchartParent,
  setFlowchartSpacing,
  ungroupFlowchartNodes,
} from '@gravionlabs/cartouche-flowchart';
import type { Alignment, Axis, Direction, Point, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasRelink } from '../../canvas/canvas-model';
import {
  addedAt,
  addedBeside,
  arrangeableIn,
  insertedAt,
  type NestedKind,
  type NextOffer,
  nextOfferOf,
} from '../nested-changes';
import { nodeName, SHAPE_TEXTS } from './flowchart-texts';

const rects = (flowchart: Flowchart) => layoutFlowchart(flowchart).elements;

/** How groups hold nodes and groups. */
export const FLOWCHART_NESTING: NestedKind<Flowchart, FlowchartNode> = {
  elements: ({ nodes }) => nodes,
  withElements: (flowchart, nodes) => ({ ...flowchart, nodes }),
  rects,
  spacing: ({ spacing }) => spacing,
  mayHold: ({ type }) => type === 'group',
  // Not one that a line would then join with something inside it.
  allowedParents: allowedFlowchartParents,
  setParent: setFlowchartParent,
  move: (flowchart, id, by) => moveFlowchartNode(flowchart, id, by),
  firstPlace: (group) => ({
    x: FLOWCHART_PADDING,
    y: flowchartSize(group, true).height + FLOWCHART_PADDING,
  }),
  nameOf: nodeName,
};

type Added = { diagram: Flowchart; id?: string };

/** A new node of the shape, with a text no node has. */
export function addNewNode(
  flowchart: Flowchart,
  shape: FlowchartShape = 'process',
  parent?: string,
): Added {
  const texts = new Set(flowchart.nodes.map((n) => n.text));
  let text = SHAPE_TEXTS[shape];
  for (let n = 2; texts.has(text); n++) text = `${SHAPE_TEXTS[shape]} ${n}`;
  const next = addFlowchartNode(flowchart, {
    text,
    shape,
    ...(parent === undefined ? {} : { parent }),
  });
  return next === flowchart ? { diagram: flowchart } : { diagram: next, id: next.nodes.at(-1)?.id };
}

/** The start of an empty flowchart. */
export function addStartNode(flowchart: Flowchart): Added {
  const next = addFlowchartNode(flowchart, { text: 'Start', shape: 'terminator' });
  return next === flowchart ? { diagram: flowchart } : { diagram: next, id: next.nodes.at(-1)?.id };
}

/** A terminator that the flow leads into and not out of. A start has no line into it. */
export const isEnd = ({ nodes, lines }: Flowchart, id: string): boolean =>
  nodes.some((n) => n.id === id && n.type !== 'group' && shapeOf(n) === 'terminator') &&
  lines.some((line) => line.to === id) &&
  !lines.some((line) => line.from === id);

/**
 * The next node after another one, in the same group, with the line to it; from an end without one.
 * See {@link addedBeside}.
 */
export const addNodeAfter = (
  flowchart: Flowchart,
  sourceId: string,
  shape: FlowchartShape = 'process',
): Added =>
  addedBeside(
    FLOWCHART_NESTING,
    flowchart,
    sourceId,
    (next, parent) => {
      const { diagram: added, id } = addNewNode(next, shape, parent);
      if (id === undefined) return { diagram: next };
      if (isEnd(flowchart, sourceId)) return { diagram: added, id };
      return { diagram: connect(added, { sourceId, targetId: id }).diagram, id };
    },
    flowchart.direction ?? 'top-bottom',
  );

/** Nothing changes for an empty text. */
export const renameNode = (flowchart: Flowchart, id: string, text: string): Flowchart =>
  changeFlowchartNode(flowchart, id, { text: text.trim() || undefined });

/** Removes the lines and nodes; what lies in a removed group moves to its parent. */
export const removeElements = (flowchart: Flowchart, ids: readonly string[]): Flowchart =>
  ids.reduce((next, id) => removeFlowchartLine(removeFlowchartNode(next, id), id), flowchart);

/** Puts the nodes into a new group with a text no node has; the id is that of the group. */
export function groupNodes(flowchart: Flowchart, ids: readonly string[]): Added {
  const texts = new Set(flowchart.nodes.map((n) => n.text));
  let text = 'Group';
  for (let n = 2; texts.has(text); n++) text = `Group ${n}`;
  const next = groupFlowchartNodes(flowchart, ids, { text });
  return next === flowchart ? { diagram: flowchart } : { diagram: next, id: next.nodes.at(-1)?.id };
}

/** The groups among `ids`. */
export const groupsAmong = (
  { nodes }: Flowchart,
  ids: readonly string[],
): readonly FlowchartNode[] => nodes.filter((n) => n.type === 'group' && ids.includes(n.id));

/** Takes the groups among `ids` apart. */
export const ungroupNodes = (flowchart: Flowchart, ids: readonly string[]): Flowchart =>
  groupsAmong(flowchart, ids).reduce((next, { id }) => ungroupFlowchartNodes(next, id), flowchart);

/** Changes all these nodes at once. */
export const changeNodes = (
  flowchart: Flowchart,
  ids: readonly string[],
  changes: FlowchartNodeChanges,
): Flowchart => ids.reduce((next, id) => changeFlowchartNode(next, id, changes), flowchart);

/** Changes all these lines at once. */
export const changeLines = (
  flowchart: Flowchart,
  ids: readonly string[],
  changes: FlowchartLineChanges,
): Flowchart => ids.reduce((next, id) => changeFlowchartLine(next, id, changes), flowchart);

/** A line from the source to the target of a drawn one. */
export function connect(flowchart: Flowchart, { sourceId, targetId }: CanvasLink): Added {
  const next = addFlowchartLine(flowchart, { from: sourceId, to: targetId });
  return next === flowchart ? { diagram: flowchart } : { diagram: next, id: next.lines.at(-1)?.id };
}

/** The node to add at the end of a line that was let go where nothing is. */
export interface NextNode {
  /** Where the line begins. */
  readonly sourceId: string;
  readonly shape: FlowchartShape;
  /** Where the pointer let go: the middle of the node. */
  readonly at: Point;
  /** The gap of the grid the node goes on; unset without snapping. */
  readonly gap?: number;
}

/** Whether a line let go there gets the menu; see {@link nextOfferOf}. */
export const nextNodeOffer = (
  flowchart: Flowchart,
  line: Pick<NextNode, 'sourceId' | 'at'>,
): NextOffer => nextOfferOf(FLOWCHART_NESTING, flowchart, line, ({ type }) => type === 'group');

/** A new node where a line was let go, with the line to it; see {@link addedAt}. */
export function addNextNode(flowchart: Flowchart, next: NextNode): Added {
  if (!nextNodeOffer(flowchart, next).menu) return { diagram: flowchart };
  return addedAt(FLOWCHART_NESTING, flowchart, next, (pinned) => {
    const { diagram: added, id } = addNewNode(pinned, next.shape);
    if (id === undefined) return { diagram: pinned };
    const joined = connect(added, { sourceId: next.sourceId, targetId: id });
    return joined.id === undefined ? { diagram: pinned } : { diagram: joined.diagram, id };
  });
}

/** The node to insert into a line. */
export interface InsertedNode {
  readonly shape: FlowchartShape;
  /** The middle of the line. */
  readonly at: Point;
  /** The gap of the grid the node goes on; unset without snapping. */
  readonly gap?: number;
}

/**
 * A new node in a line, in the group both ends lie in: the line leads to it, keeping all else, and a
 * new one leads from it to the old target. See {@link insertedAt}.
 */
export function insertNode(
  flowchart: Flowchart,
  lineId: string,
  { shape, at, gap }: InsertedNode,
): Added {
  const line = flowchart.lines.find((l) => l.id === lineId);
  if (!line) return { diagram: flowchart };
  const place = { ends: [line.from, line.to] as const, at, gap };
  return insertedAt(FLOWCHART_NESTING, flowchart, place, (next, parent) => {
    const { diagram: added, id } = addNewNode(next, shape, parent);
    if (id === undefined) return { diagram: next };
    const led = changeFlowchartLine(added, lineId, { to: id });
    const joined = connect(led, { sourceId: id, targetId: line.to });
    return led === added || joined.id === undefined
      ? { diagram: next }
      : { diagram: joined.diagram, id };
  });
}

/** A line whose end was dragged to another node. */
export const moveLineEnd = (
  flowchart: Flowchart,
  { id, sourceId, targetId }: CanvasRelink,
): Flowchart => changeFlowchartLine(flowchart, id, { from: sourceId, to: targetId });

/** The line under another text; an empty one removes it. The text as it is changes nothing. */
export function changeLineText(flowchart: Flowchart, id: string, text: string): Flowchart {
  const line = flowchart.lines.find((l) => l.id === id);
  if (!line || text === (line.text ?? '')) return flowchart;
  return changeFlowchartLine(flowchart, id, { text: text.trim() });
}

/** The selected nodes that can be aligned and distributed; see {@link arrangeableIn}. */
export const arrangeable = ({ nodes }: Flowchart, ids: readonly string[]): readonly string[] =>
  arrangeableIn(nodes, ids);

export const alignNodes = (
  flowchart: Flowchart,
  ids: readonly string[],
  alignment: Alignment,
): Flowchart => alignFlowchartNodes(flowchart, ids, alignment, rects);

export const distributeNodes = (
  flowchart: Flowchart,
  ids: readonly string[],
  axis: Axis,
): Flowchart => distributeFlowchartNodes(flowchart, ids, axis, rects);

/** Choosing what holds already is no change. */
export const setDirection = (flowchart: Flowchart, direction: Direction): Flowchart =>
  direction === (flowchart.direction ?? 'top-bottom')
    ? flowchart
    : setFlowchartDirection(flowchart, direction);

/** `normal` is stored as no value. */
export function setSpacing(flowchart: Flowchart, spacing: Spacing): Flowchart {
  if (spacing === (flowchart.spacing ?? 'normal')) return flowchart;
  return setFlowchartSpacing(flowchart, spacing === 'normal' ? undefined : spacing);
}

/** Whether a node has a given position. */
export const isArranged = ({ nodes }: Flowchart): boolean => nodes.some((n) => n.position);
