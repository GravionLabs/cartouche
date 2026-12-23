// Where the lines and labels of the transitions go, once: the SVG and the canvas draw the same.

import {
  byPair,
  type Ends,
  labelPlace,
  OPEN_ARROW,
  orthogonal,
  pairOf,
  PARALLEL_GAP,
  RectIndex,
  segmentIndex,
  textSize,
} from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';
import { transitionText } from './labels';
import type { StateDiagramLayout } from './layout';
import type { State, StateDiagram, Transition } from './model';
import { ancestorsOf, type Nesting, nestingOf } from './nesting';
import { stateSize } from './size';

/** The radius of the corners of a line. */
export const CORNER = 8;
/** The room of the border of a state with others inside, which no label is to lie on. */
const BORDER = 2;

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
  const rect = (id: string) => layout.elements.get(id)!;
  const states = new Map(diagram.states.map((state) => [state.id, state]));
  const nesting = nestingOf(diagram.states);
  const known = diagram.transitions.filter(({ id }) => layout.routes.has(id));
  const pairs = byPair(known);
  const obstaclesFor = obstacleIndex(diagram.states, nesting, rect);

  const transitions = known.map((transition) => {
    const { from, to } = transition;
    const route = layout.routes.get(transition.id)!;
    const above = [ancestorsOf(nesting, from), ancestorsOf(nesting, to)] as const;
    // The loop and the line between a state and one that holds it already run at right angles.
    if (from === to || above[0].includes(to) || above[1].includes(from)) {
      return { transition, points: route };
    }
    const pair = pairs.get(pairOf(transition))!;
    const points = orthogonal(
      onDot(route[0]!, states.get(from)!, nesting, rect(from)),
      onDot(route[route.length - 1]!, states.get(to)!, nesting, rect(to)),
      rect(from),
      rect(to),
      obstaclesFor(new Set([...above[0], ...above[1]])),
      (pair.indexOf(transition) - (pair.length - 1) / 2) * PARALLEL_GAP,
      ENDS,
    );
    return { transition, points };
  });
  return { transitions, texts: transitionTexts(transitions, diagram.states, nesting, rect) };
}

/** Room for the arrow and for the corner before it. */
const ENDS: Ends = { start: CORNER, end: OPEN_ARROW.width + CORNER };

/** A line ends on the middle of a side of the box of a dot: elsewhere it would miss the circle. */
function onDot(point: Point, state: State, { childrenOf }: Nesting, rect: Rect): Point {
  if (state.type === 'state' || childrenOf.has(state.id)) return point;
  const level = point.y === rect.y || point.y === rect.y + rect.height;
  return level
    ? { x: rect.x + rect.width / 2, y: point.y }
    : { x: point.x, y: rect.y + rect.height / 2 };
}

/** The heading of a state with others inside: its name and activities. */
const headingOf = (state: State, { x, y, width }: Rect): Rect => ({
  x,
  y,
  width,
  height: stateSize(state, true).height,
});

/**
 * What a line should go around: every card, but of the states that one of its ends lies in only the
 * headings, as it has to cross their borders.
 */
function obstacleIndex(
  states: readonly State[],
  { childrenOf }: Nesting,
  rect: (id: string) => Rect,
): (holders: ReadonlySet<string>) => RectIndex {
  const made = new Map<string, RectIndex>();
  return (holders) => {
    const key = JSON.stringify([...holders].sort());
    let index = made.get(key);
    if (!index) {
      index = new RectIndex(
        states.map((s) =>
          childrenOf.has(s.id) && holders.has(s.id) ? headingOf(s, rect(s.id)) : rect(s.id),
        ),
      );
      made.set(key, index);
    }
    return index;
  };
}

/**
 * The labels in the middle of their lines, else beside them. A state with others inside takes only
 * its heading and its border: between those, labels have their place.
 */
function transitionTexts(
  routed: StateTransitionDrawing['transitions'],
  states: readonly State[],
  { childrenOf }: Nesting,
  rect: (id: string) => Rect,
): TransitionText[] {
  const segments = segmentIndex(routed.map(({ points }) => points));
  const taken = new RectIndex(
    states.flatMap((state) => {
      const box = rect(state.id);
      if (!childrenOf.has(state.id)) return [box];
      const { x, y, width, height } = box;
      return [
        headingOf(state, box),
        { x, y, width: BORDER, height },
        { x: x + width - BORDER, y, width: BORDER, height },
        { x, y: y + height - BORDER, width, height: BORDER },
      ];
    }),
  );
  const placed = new RectIndex();
  return routed.flatMap(({ transition, points }) => {
    const text = transitionText(transition);
    if (!text) return [];
    const { x, y, box } = labelPlace(points, textSize(text), taken, placed, segments);
    taken.add(box);
    placed.add(box);
    return [{ transitionId: transition.id, text, x, y, box }];
  });
}
