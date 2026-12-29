// Where the lines and labels of the transitions go, once: the SVG and the canvas draw the same.

import { type Ends, OPEN_ARROW, drawNestedLines } from '@gravionlabs/cartouche-drawing';
import { isHorizontal, type Point, type Rect } from '@gravionlabs/cartouche-format';
import { transitionText } from './labels';
import type { StateDiagramLayout } from './layout';
import type { StateDiagram, Transition } from './model';
import { isBar, pseudostateOf } from './pseudostates';
import { stateSize } from './size';

/** The radius of the corners of a line. */
export const CORNER = 8;

export interface TransitionText {
  readonly transitionId: string;
  readonly text: string;
  /** The middle of the text. */
  readonly x: number;
  readonly y: number;
  /** The room it takes there. */
  readonly box: Rect;
}

export interface StateTransitionDrawing {
  /** Each transition between known states, with its line of right angles from `from` to `to`. */
  readonly transitions: readonly {
    readonly transition: Transition;
    readonly points: readonly Point[];
  }[];
  /** The labels, clear of the cards, of the headings and of each other. */
  readonly texts: readonly TransitionText[];
}

export function drawStateTransitions(
  diagram: StateDiagram,
  layout: StateDiagramLayout,
): StateTransitionDrawing {
  const { lines, labels } = drawNestedLines({
    elements: diagram.states,
    links: diagram.transitions,
    rects: layout.elements,
    routes: layout.routes,
    // A diamond too: its corners are the middles of the sides of its box.
    isDot: (state) => pseudostateOf(state) !== undefined,
    // The ends on a bar are spread along it instead.
    bars: { isBar, sideways: isHorizontal(diagram.direction ?? 'top-bottom') },
    headingOf: (state) => stateSize(state, true).height,
    labelOf: transitionText,
    ends: ENDS,
  });
  return {
    transitions: lines.map(({ link, points }) => ({ transition: link, points })),
    texts: labels.map(({ linkId, ...label }) => ({ transitionId: linkId, ...label })),
  };
}

/** Room for the arrow and for the corner before it. */
const ENDS: Ends = { start: CORNER, end: OPEN_ARROW.width + CORNER };
