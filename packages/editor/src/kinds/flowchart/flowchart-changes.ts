// What the gestures on the canvas do to a flowchart; each is one call of `DocumentStore.apply`.
import {
  addFlowchartLine,
  addFlowchartNode,
  alignFlowchartNodes,
  changeFlowchartLine,
  changeFlowchartNode,
  distributeFlowchartNodes,
  type Flowchart,
  FLOWCHART_PADDING,
  type FlowchartNode,
  type FlowchartShape,
  flowchartSize,
  layoutFlowchart,
  moveFlowchartNode,
  removeFlowchartLine,
  removeFlowchartNode,
  setFlowchartDirection,
  setFlowchartParent,
  setFlowchartSpacing,
} from '@gravionlabs/cartouche-flowchart';
import type { Alignment, Axis, Direction, Spacing } from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasRelink } from '../../canvas/canvas-model';
import { addedBeside, arrangeableIn, type NestedKind } from '../nested-changes';
import { nodeName, SHAPE_TEXTS } from './flowchart-texts';

const rects = (flowchart: Flowchart) => layoutFlowchart(flowchart).elements;

/** How groups hold nodes and groups. */
export const FLOWCHART_NESTING: NestedKind<Flowchart, FlowchartNode> = {
  elements: ({ nodes }) => nodes,
  withElements: (flowchart, nodes) => ({ ...flowchart, nodes }),
  rects,
  spacing: ({ spacing }) => spacing,
  mayHold: ({ type }) => type === 'group',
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

/** A new process beside another node; see {@link addedBeside}. */
export const addNodeBeside = (flowchart: Flowchart, beside: string): Added =>
  addedBeside(FLOWCHART_NESTING, flowchart, beside, (next, parent) =>
    addNewNode(next, 'process', parent),
  );

/** Nothing changes for an empty text. */
export const renameNode = (flowchart: Flowchart, id: string, text: string): Flowchart =>
  changeFlowchartNode(flowchart, id, { text: text.trim() || undefined });

/** Removes the lines and nodes; what lies in a removed group moves to its parent. */
export const removeElements = (flowchart: Flowchart, ids: readonly string[]): Flowchart =>
  ids.reduce((next, id) => removeFlowchartLine(removeFlowchartNode(next, id), id), flowchart);

/** A line from the source to the target of a drawn one. */
export function connect(flowchart: Flowchart, { sourceId, targetId }: CanvasLink): Added {
  const next = addFlowchartLine(flowchart, { from: sourceId, to: targetId });
  return next === flowchart ? { diagram: flowchart } : { diagram: next, id: next.lines.at(-1)?.id };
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
