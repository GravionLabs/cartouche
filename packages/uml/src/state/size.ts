import { barSize, textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { State } from './model';
import { pseudostateOf } from './pseudostates';

// The room a state takes, from the fixed estimate of `textSize`. In pixels.
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 120;

/** The measures of the card of a state that its size is made of, for whoever draws it. */
export const STATE_CARD = {
  line: textSize('x').height,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
} as const;

/** The rows below the name: what is done on entering, while in the state and on leaving. */
export function activityTexts({ entry, do: during, exit }: State): readonly string[] {
  return [
    ...(entry ? [`entry / ${entry}`] : []),
    ...(during ? [`do / ${during}`] : []),
    ...(exit ? [`exit / ${exit}`] : []),
  ];
}

/**
 * The size of the card of a state. For one that others lie in (`holds`) it is the least it takes:
 * its height is that of its heading. A pseudostate without others inside is a small shape; the bar
 * of a fork or join lies across the direction of the diagram, upright when that is `sideways`, and is
 * long enough for `ways`, the number of transitions that end on one of its sides.
 */
export function stateSize(state: State, holds = false, sideways = false, ways = 0): Size {
  const pseudostate = pseudostateOf(state);
  if (!holds && pseudostate) return pseudostate.size ?? barSize(sideways, ways);
  const parts = [[state.name ?? ''], activityTexts(state)]
    .filter((texts) => texts.length > 0)
    .map((texts) => textSize(texts.join('\n')));
  return {
    width: Math.max(MIN_WIDTH, ...parts.map(({ width }) => width + 2 * PADDING_X)),
    height: parts.reduce((sum, { height }) => sum + height + 2 * PADDING_Y, 0),
  };
}
