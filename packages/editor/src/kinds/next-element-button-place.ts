// Where the "+" of the selected element stands, for whatever kind.
import type { Direction, Point, Rect } from '@gravionlabs/cartouche-format';

/** The width and height of the button on the screen, at any zoom; the least target of WCAG 2.5.8. */
export const BUTTON_SIZE = 28;

/*
 * The canvas draws these with the zoom, so they are units of the diagram: how far around its middle
 * the dot of an element is hit, how far from the end of a line the middle of its handle is, and how
 * far around that it is hit. See `canvas-lines.css`.
 */
const DOT_REACH = 14;
const HANDLE_FROM_END = 8;
const HANDLE_REACH = 14;

/** Room on the screen between the button and what it keeps clear of. */
const MARGIN = 4;
/** How many places are tried ahead, and to each side. */
const ALONG = 4;
const ACROSS = 8;
/** A step away from the element counts as much as this many to a side: farther off it looks like another's. */
const AWAY = 4;

const AHEAD: Readonly<Record<Direction, Point>> = {
  'top-bottom': { x: 0, y: 1 },
  'bottom-top': { x: 0, y: -1 },
  'left-right': { x: 1, y: 0 },
  'right-left': { x: -1, y: 0 },
};

export interface ButtonSurroundings {
  /** The element the button is of. */
  readonly rect: Rect;
  readonly direction: Direction;
  /** All elements, that one among them. */
  readonly elements: readonly Rect[];
  /** The points of all lines. */
  readonly paths: readonly (readonly Point[])[];
  readonly scale: number;
}

const around = ({ x, y }: Point, reach: number): Rect => ({
  x: x - reach,
  y: y - reach,
  width: 2 * reach,
  height: 2 * reach,
});

/** The point this far from `from` towards `to`. */
function towards(from: Point, to: Point, distance: number): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return {
    x: from.x + ((to.x - from.x) / length) * distance,
    y: from.y + ((to.y - from.y) / length) * distance,
  };
}

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const holds = (outer: Rect, inner: Rect): boolean =>
  outer.x <= inner.x &&
  outer.y <= inner.y &&
  outer.x + outer.width >= inner.x + inner.width &&
  outer.y + outer.height >= inner.y + inner.height;

/**
 * The middle of the button, in units of the diagram: beside the element in the direction of the flow,
 * as near to it and to its middle as it covers no dot and no end of a line, and where possible also
 * no other element and no line.
 */
export function buttonPlace({
  rect,
  direction,
  elements,
  paths,
  scale,
}: ButtonSurroundings): Point {
  const ahead = AHEAD[direction];
  const size = BUTTON_SIZE / scale;
  const margin = MARGIN / scale;
  const dots = elements.map(({ x, y, width, height }) =>
    around({ x: x + width, y: y + height / 2 }, DOT_REACH),
  );
  const lines = paths.filter((path) => path.length > 1);
  const ends = lines.flatMap((path) => [
    around(towards(path[0]!, path[1]!, HANDLE_FROM_END), HANDLE_REACH),
    around(towards(path.at(-1)!, path.at(-2)!, HANDLE_FROM_END), HANDLE_REACH),
  ]);
  const segments = lines.flatMap((path) =>
    path.slice(1).map((to, i) => {
      const from = path[i]!;
      return {
        x: Math.min(from.x, to.x) - 1,
        y: Math.min(from.y, to.y) - 1,
        width: Math.abs(to.x - from.x) + 2,
        height: Math.abs(to.y - from.y) + 2,
      };
    }),
  );
  // A group around the element is where the button belongs.
  const others = elements.filter((other) => !holds(other, rect));

  const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const reach = (ahead.x !== 0 ? rect.width : rect.height) / 2 + size / 2 + margin;
  const step = size / 2 + margin;
  const places = Array.from({ length: ALONG }, (_, along) =>
    Array.from({ length: 2 * ACROSS + 1 }, (_, i) => {
      // 0, 1, -1, 2, -2, …
      const across = i % 2 === 1 ? (i + 1) / 2 : -i / 2;
      return {
        cost: along * AWAY + Math.abs(across),
        x: middle.x + ahead.x * (reach + along * step) + Math.abs(ahead.y) * across * step,
        y: middle.y + ahead.y * (reach + along * step) + Math.abs(ahead.x) * across * step,
      };
    }),
  )
    .flat()
    .sort((a, b) => a.cost - b.cost);

  const clearOf = (blocked: readonly Rect[]) =>
    places.find((place) => {
      const button = around(place, size / 2);
      return !blocked.some((area) => overlap(button, area));
    });
  const { x, y } =
    clearOf([...dots, ...ends, ...others, ...segments]) ??
    clearOf([...dots, ...ends]) ??
    places.at(-1)!;
  return { x, y };
}
