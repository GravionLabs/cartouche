import { textSize } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect, Size } from '@gravionlabs/cartouche-format';
import type { ComponentElement } from './model';

// The room an element takes, from the fixed estimate of `textSize`. In pixels.
const LINE = textSize('x').height;
const PADDING_X = 12;
const PADDING_Y = 8;
const MIN_WIDTH = 120;
/** The room of the component symbol in the corner. */
const ICON_ROOM = 22;
const TAB_PADDING_Y = 4;
/** What of a package is wider than its tab, at least, and what of an empty one is below it. */
const BESIDE_TAB = 20;
const EMPTY_BODY = 32;
/** The circle of an interface, and the half circle around it where it is required. */
const RADIUS = 12;
const SOCKET = 17;

/** The measures an element is made of, for whoever draws it. */
export const COMPONENT_CARD = {
  line: LINE,
  paddingX: PADDING_X,
  paddingY: PADDING_Y,
  iconRoom: ICON_ROOM,
  tabPaddingY: TAB_PADDING_Y,
  radius: RADIUS,
  socket: SOCKET,
} as const;

/** The rows of the heading of a component: its stereotype and below it its name. */
export function componentTexts({ name, stereotype }: ComponentElement): {
  readonly stereotype: readonly string[];
  readonly name: readonly string[];
} {
  return {
    stereotype: stereotype ? `«${stereotype}»`.split('\n') : [],
    name: name.split('\n'),
  };
}

/** The size of the tab of a package, which has its name. */
export function tabSize({ name }: ComponentElement): Size {
  const text = textSize(name);
  return { width: text.width + 2 * PADDING_X, height: text.height + 2 * TAB_PADDING_Y };
}

/**
 * The size of an element. For one that others lie in (`holds`) it is the least it takes: its height
 * is that of its heading. An interface without others inside takes its circle, with room for the half
 * circle around it, and its name below.
 */
export function componentSize(element: ComponentElement, holds = false): Size {
  if (element.type === 'package') {
    const tab = tabSize(element);
    const width = tab.width + BESIDE_TAB;
    return holds
      ? { width, height: tab.height }
      : { width: Math.max(MIN_WIDTH, width), height: tab.height + EMPTY_BODY };
  }
  if (element.type === 'interface' && !holds) {
    const name = textSize(element.name);
    return { width: Math.max(2 * SOCKET, name.width + 8), height: 2 * SOCKET + name.height };
  }
  const texts = componentTexts(element);
  const rows = [...texts.stereotype, ...texts.name];
  return {
    width: Math.max(MIN_WIDTH, textSize(rows.join('\n')).width + 2 * PADDING_X + ICON_ROOM),
    height: rows.length * LINE + 2 * PADDING_Y,
  };
}

/** The middle of the circle of an interface in its rectangle. */
export const interfaceCircle = ({ x, y, width }: Rect): Point => ({
  x: x + width / 2,
  y: y + SOCKET,
});

/** The room of the name of an interface, below its circle. */
export const interfaceName = ({ x, y, width, height }: Rect): Rect => ({
  x,
  y: y + 2 * SOCKET,
  width,
  height: height - 2 * SOCKET,
});
