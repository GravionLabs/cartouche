import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { State } from './model';

// The room a state takes, from the fixed estimate of `textSize`. In pixels.
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 120;
const INITIAL: Size = { width: 20, height: 20 };
const FINAL: Size = { width: 24, height: 24 };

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
 * its height is that of its heading. A pseudostate without others inside is a dot.
 */
export function stateSize(state: State, holds = false): Size {
  if (!holds && state.type !== 'state') return state.type === 'initial' ? INITIAL : FINAL;
  const parts = [[state.name ?? ''], activityTexts(state)]
    .filter((texts) => texts.length > 0)
    .map((texts) => textSize(texts.join('\n')));
  return {
    width: Math.max(MIN_WIDTH, ...parts.map(({ width }) => width + 2 * PADDING_X)),
    height: parts.reduce((sum, { height }) => sum + height + 2 * PADDING_Y, 0),
  };
}
