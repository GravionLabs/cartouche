import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Size } from '@gravionlabs/cartouche-format';
import type { DeploymentElement } from './model';

// The room an element takes, from the fixed estimate of `textSize`. In pixels.
const LINE = textSize('x').height;
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 120;
/** The room of the document symbol in the corner of an artifact. */
const ICON_ROOM = 22;
/** How far the top and the right side of the box of a node reach behind its front. */
const DEPTH = 10;

/** The measures an element is made of, for whoever draws it. */
export const DEPLOYMENT_CARD = {
  line: LINE,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
  iconRoom: ICON_ROOM,
  depth: DEPTH,
} as const;

/** The rows of an element: «stereotype», or «artifact», and below it its name. */
export function deploymentTexts({ type, name, stereotype }: DeploymentElement): {
  readonly stereotype: readonly string[];
  readonly name: readonly string[];
} {
  const keyword = type === 'artifact' ? 'artifact' : stereotype;
  return {
    stereotype: keyword ? `«${keyword}»`.split('\n') : [],
    name: name.split('\n'),
  };
}

/**
 * The size of an element; that of a node includes the depth of its box. For one that others lie in
 * (`holds`) it is the least it takes: its height is that of its heading.
 */
export function deploymentSize(element: DeploymentElement, holds = false): Size {
  const texts = deploymentTexts(element);
  const rows = [...texts.stereotype, ...texts.name];
  const artifact = element.type === 'artifact';
  const depth = artifact ? 0 : DEPTH;
  const text = textSize(rows.join('\n')).width + 2 * PADDING_X + (artifact ? ICON_ROOM : 0);
  const height = rows.length * LINE + 2 * PADDING_Y;
  return {
    width: Math.max(MIN_WIDTH, text) + depth,
    height: (holds || artifact ? height : Math.max(3 * LINE, height)) + depth,
  };
}
