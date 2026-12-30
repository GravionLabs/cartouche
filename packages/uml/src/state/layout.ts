import { busiestSide, layoutNested } from '@gravionlabs/cartouche-drawing';
import { type DiagramLayout, isHorizontal, type Point } from '@gravionlabs/cartouche-format';
import { transitionText } from './labels';
import type { StateDiagram } from './model';
import { stateSize } from './size';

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
 */
export function layoutStateDiagram(diagram: StateDiagram): StateDiagramLayout {
  const sideways = isHorizontal(diagram.direction ?? 'top-bottom');
  const ways = busiestSide(diagram.transitions);
  return layoutNested({
    elements: diagram.states,
    links: diagram.transitions,
    direction: diagram.direction,
    spacing: diagram.spacing,
    sizeOf: (state, holds) => stateSize(state, holds, sideways, ways.get(state.id)),
    labelOf: transitionText,
    padding: STATE_PADDING,
  });
}
