import { busiestSide, layoutAnnotations, layoutNested } from '@gravionlabs/cartouche-drawing';
import {
  type Annotation,
  type DiagramLayout,
  isHorizontal,
  type Point,
  unionRects,
} from '@gravionlabs/cartouche-format';
import { transitionText } from './labels';
import type { StateDiagram } from './model';
import { stateSize } from './size';
import { drawStateTransitions } from './transitions';

/**
 * Room between the border of a state and the states inside it; below its heading too. A transition
 * of a state to itself fits into it.
 */
export const STATE_PADDING = 40;

export interface StateDiagramLayout extends DiagramLayout {
  /**
   * The line of each transition by its id, from the border of `from` to the border of `to`. A
   * transition from or to an unknown state has none.
   */
  readonly routes: ReadonlyMap<string, readonly Point[]>;
}

/**
 * Places every state and transition. Given positions are kept, and a state with others inside
 * encloses them; the same diagram gives the same layout, in whole pixels.
 *
 * States without a position are placed in layers, in the direction and spacing of the diagram. Where
 * some states of one level are placed already, by a position of their own or of a state inside them,
 * the others go to the right of them, or else below.
 *
 * Notes and frames come last and move nothing: they follow from the places of all the others.
 */
export function layoutStateDiagram(diagram: StateDiagram): StateDiagramLayout {
  const sideways = isHorizontal(diagram.direction ?? 'top-bottom');
  const ways = busiestSide(diagram.transitions);
  const layout = layoutNested({
    elements: diagram.states,
    links: diagram.transitions,
    direction: diagram.direction,
    spacing: diagram.spacing,
    sizeOf: (state, holds) => stateSize(state, holds, sideways, ways.get(state.id)),
    labelOf: transitionText,
    padding: STATE_PADDING,
  });
  return diagram.annotations ? withAnnotations(layout, diagram, diagram.annotations) : layout;
}

/** The layout with the places of the notes and frames, which leave everything else where it is. */
function withAnnotations(
  layout: StateDiagramLayout,
  diagram: StateDiagram,
  annotated: readonly Annotation[],
): StateDiagramLayout {
  const { transitions, texts } = drawStateTransitions(diagram, layout);
  const lines = new Map(transitions.map(({ transition, points }) => [transition.id, points]));
  const boxes = new Map(layout.elements);
  // A transition as it is drawn, with its label.
  for (const [id, points] of lines) {
    boxes.set(id, unionRects(points.map((point) => ({ ...point, width: 0, height: 0 }))));
  }
  for (const { transitionId, box } of texts) {
    boxes.set(transitionId, unionRects([boxes.get(transitionId)!, box]));
  }
  const parents = new Set(diagram.states.map(({ parent }) => parent));
  const annotations = layoutAnnotations(annotated, {
    boxes,
    lines,
    taken: [
      // Of a state with others inside only its heading: what lies in it is free room.
      ...diagram.states.map((state) => {
        const box = boxes.get(state.id)!;
        return parents.has(state.id) ? { ...box, height: stateSize(state, true).height } : box;
      }),
      ...texts.map(({ box }) => box),
    ],
  });
  const elements = new Map(layout.elements);
  for (const [id, { box }] of annotations.frames) elements.set(id, box);
  for (const [id, box] of annotations.notes) elements.set(id, box);
  return { ...layout, bounds: unionRects([...elements.values()]), elements, annotations };
}
