// What the gestures on the canvas do to an activity diagram; each is one call of
// `DocumentStore.apply`.
import {
  type ActivityDiagram,
  type ActivityNode,
  type ActivityNodeType,
  addActivityFlow,
  addActivityNode,
  changeActivityFlow,
  changeActivityNode,
  layoutActivityDiagram,
  removeActivityFlow,
  removeActivityNode,
  setActivityDirection,
  setActivitySpacing,
} from '@gravionlabs/cartouche-uml';
import {
  alignedPlaces,
  type Alignment,
  type Axis,
  type Direction,
  distributedPlaces,
  placesBeside,
  type Point,
  type Rect,
  type Spacing,
} from '@gravionlabs/cartouche-format';
import type { CanvasLink, CanvasMove, CanvasRelink } from '../../canvas/canvas-model';
import { arrangeableIn, arrangingMoves, movedElements, placeElements } from '../nested-changes';
import { TYPE_TEXTS } from './activity-texts';

const withNodes = (diagram: ActivityDiagram, nodes: readonly ActivityNode[]): ActivityDiagram =>
  nodes === diagram.nodes ? diagram : { ...diagram, nodes };

/** Stores where nodes were moved to; see {@link movedElements}. */
export function moveElements(
  diagram: ActivityDiagram,
  moves: readonly CanvasMove[],
): ActivityDiagram {
  const { elements } = layoutActivityDiagram(diagram);
  return withNodes(diagram, movedElements(diagram.nodes, elements, moves));
}

/** Removes the flows, and the nodes with all their flows. */
export function removeElements(diagram: ActivityDiagram, ids: readonly string[]): ActivityDiagram {
  return ids.reduce((next, id) => removeActivityFlow(removeActivityNode(next, id), id), diagram);
}

/** Why no flow may lead from the one node to the other; `undefined` if it may. */
export function refusal(
  { nodes }: ActivityDiagram,
  { sourceId, targetId }: Partial<CanvasLink>,
): string | undefined {
  const type = (id: string | undefined) => nodes.find((n) => n.id === id)?.type;
  if (type(sourceId) === 'final') return 'nothing leads out of an end';
  if (type(targetId) === 'initial') return 'nothing leads into a start';
  return undefined;
}

/** A flow from the source to the target of a drawn line. */
export function relate(
  diagram: ActivityDiagram,
  { sourceId, targetId }: CanvasLink,
): { diagram: ActivityDiagram; id?: string } {
  const next = addActivityFlow(diagram, { from: sourceId, to: targetId });
  return next === diagram ? { diagram } : { diagram: next, id: next.flows.at(-1)?.id };
}

/** A flow whose end was dragged to another node. */
export function moveFlowEnd(
  diagram: ActivityDiagram,
  { id, sourceId, targetId }: CanvasRelink,
): ActivityDiagram {
  return changeActivityFlow(diagram, id, { from: sourceId, to: targetId });
}

/** A new node; an action gets a name no node has. */
export function addNewNode(
  diagram: ActivityDiagram,
  type: ActivityNodeType = 'action',
): { diagram: ActivityDiagram; id?: string } {
  let name: string | undefined;
  if (type === 'action') {
    const names = new Set(diagram.nodes.map((n) => n.name));
    name = 'Action';
    for (let n = 2; names.has(name); n++) name = `Action${n}`;
  }
  const next = addActivityNode(diagram, { type, ...(name === undefined ? {} : { name }) });
  return next === diagram ? { diagram } : { diagram: next, id: next.nodes.at(-1)?.id };
}

/**
 * A new action beside a node: to the right, else below, left or above, where it covers no node. Like
 * a move, it first stores where everything is, so that nothing else is arranged anew.
 */
export function addActionBeside(
  diagram: ActivityDiagram,
  beside: string,
): { diagram: ActivityDiagram; id?: string } {
  if (!diagram.nodes.some((n) => n.id === beside)) return { diagram };
  const { elements } = layoutActivityDiagram(diagram);
  const pinned = withNodes(
    diagram,
    placeElements(diagram.nodes, ({ id }) => elements.get(id)),
  );
  const { diagram: added, id } = addNewNode(pinned);
  if (id === undefined) return { diagram };
  const [place] = placesBeside(
    elements.get(beside)!,
    layoutActivityDiagram(added).elements.get(id)!,
    diagram.nodes.map((n) => elements.get(n.id)!),
  );
  const nodes = placeElements(added.nodes, (node) => (node.id === id ? place : undefined));
  return { diagram: withNodes(added, nodes), id };
}

/** Nothing changes for an empty name of an action; a decision loses its name. */
export function renameNode(diagram: ActivityDiagram, id: string, name: string): ActivityDiagram {
  return changeActivityNode(diagram, id, { name: name.trim() || undefined });
}

/**
 * What giving a node another type takes away, as a question to ask before; `undefined` if it takes
 * nothing.
 */
export function typeChangeLoss(
  diagram: ActivityDiagram,
  id: string,
  type: ActivityNodeType,
): string | undefined {
  const next = changeActivityNode(diagram, id, { type });
  if (next === diagram) return undefined;
  const name = diagram.nodes.find((n) => n.id === id)?.name;
  const flows = diagram.flows.length - next.flows.length;
  const lost = [
    name !== undefined && next.nodes.find((n) => n.id === id)?.name === undefined
      ? `its name "${name.replace(/\s*\n\s*/g, ' ')}"`
      : '',
    flows === 0
      ? ''
      : `${flows === 1 ? 'the flow' : `the ${flows} flows`} ${type === 'initial' ? 'into' : 'out of'} it`,
  ].filter(Boolean);
  return lost.length === 0
    ? undefined
    : `As ${TYPE_TEXTS[type].toLowerCase()} the node loses ${lost.join(' and ')}.`;
}

/** The selected nodes, which can be aligned and distributed. */
export const arrangeable = ({ nodes }: ActivityDiagram, ids: readonly string[]) =>
  arrangeableIn(nodes, ids);

export function alignNodes(
  diagram: ActivityDiagram,
  ids: readonly string[],
  alignment: Alignment,
): ActivityDiagram {
  return arrange(diagram, ids, 2, (rects) => alignedPlaces(rects, alignment));
}

export function distributeNodes(
  diagram: ActivityDiagram,
  ids: readonly string[],
  axis: Axis,
): ActivityDiagram {
  return arrange(diagram, ids, 3, (rects) => distributedPlaces(rects, axis));
}

function arrange(
  diagram: ActivityDiagram,
  ids: readonly string[],
  least: number,
  places: (rects: readonly Rect[]) => readonly Point[],
): ActivityDiagram {
  const { elements } = layoutActivityDiagram(diagram);
  return moveElements(diagram, arrangingMoves(diagram.nodes, elements, ids, least, places));
}

/** Choosing what holds already is no change. */
export function setDirection(diagram: ActivityDiagram, direction: Direction): ActivityDiagram {
  return direction === (diagram.direction ?? 'top-bottom')
    ? diagram
    : setActivityDirection(diagram, direction);
}

/** `normal` is stored as no value. */
export function setSpacing(diagram: ActivityDiagram, spacing: Spacing): ActivityDiagram {
  if (spacing === (diagram.spacing ?? 'normal')) return diagram;
  return setActivitySpacing(diagram, spacing === 'normal' ? undefined : spacing);
}

/** Whether a node has a given position. */
export const isArranged = ({ nodes }: ActivityDiagram): boolean => nodes.some((n) => n.position);
