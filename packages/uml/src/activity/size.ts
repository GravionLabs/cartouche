import { barSize, textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { ActivityFlow, ActivityNode } from './model';

/** Room between a decision and its name. */
export const NAME_GAP = 4;

// The room a node takes, from the fixed estimate of `textSize`. In pixels.
const PADDING_X = 12;
const PADDING_Y = 10;
const MIN_WIDTH = 120;
const INITIAL: Size = { width: 20, height: 20 };
const FINAL: Size = { width: 24, height: 24 };
const DECISION: Size = { width: 32, height: 32 };

/** The measures of the card of an action that its size is made of, for whoever draws it. */
export const ACTIVITY_CARD = {
  line: textSize('x').height,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
} as const;

/** The label of a flow: its guard in square brackets; empty without one. */
export const flowText = ({ guard }: ActivityFlow): string => (guard ? `[${guard}]` : '');

/**
 * The size of the shape of a node; the name of a decision stands beside it. A bar lies across the
 * direction of the diagram, upright when that is `sideways`, and is long enough for `flows`, the
 * number of flows that end on one of its sides.
 */
export function activitySize(node: ActivityNode, sideways = false, flows = 0): Size {
  switch (node.type) {
    case 'initial':
      return INITIAL;
    case 'final':
      return FINAL;
    case 'decision':
      return DECISION;
    case 'fork':
      return barSize(sideways, flows);
    case 'action': {
      const text = textSize(node.name ?? '');
      return {
        width: Math.max(MIN_WIDTH, text.width + 2 * PADDING_X),
        height: text.height + 2 * PADDING_Y,
      };
    }
  }
}
