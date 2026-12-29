// A way around for a line that the shared router leaves running through a node: it cannot go around
// when both ends are level with each other, as of a line that leads back up a column of nodes.

import type { RectIndex } from '@gravionlabs/cartouche-drawing';
import type { Point, Rect } from '@gravionlabs/cartouche-format';

/** How far a way around stays from what it passes. */
const CLEARANCE = 24;

/** The rectangles that a line of right angles runs through; along a border is not through. */
function crossed(line: readonly Point[], rects: RectIndex): Set<Rect> {
  const through = new Set<Rect>();
  line.slice(1).forEach((b, i) => {
    const a = line[i]!;
    rects.collect(
      {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      },
      through,
    );
  });
  return through;
}

/** With `x` and `y` changed round. */
const turnedPoint = ({ x, y }: Point): Point => ({ x: y, y: x });
const turnedRect = ({ x, y, width, height }: Rect): Rect => ({
  x: y,
  y: x,
  width: height,
  height: width,
});

const length = (line: readonly Point[]): number =>
  line
    .slice(1)
    .reduce((sum, b, i) => sum + Math.abs(b.x - line[i]!.x) + Math.abs(b.y - line[i]!.y), 0);

/**
 * `line` as it is when it runs through nothing. Else the better of the two ways from a side of
 * `from` past everything in its way to the same side of `to`: left or right of them, or above or
 * below for a flowchart that runs `sideways`. It is taken only when it runs through less.
 */
export function around(
  line: readonly Point[],
  from: Rect,
  to: Rect,
  obstacles: RectIndex,
  sideways: boolean,
): readonly Point[] {
  const through = crossed(line, obstacles).size;
  if (through === 0) return line;
  // Worked out for a flowchart that runs up or down; turned round for one that runs sideways.
  const turn = sideways ? turnedPoint : (point: Point) => point;
  const [a, b] = sideways ? [turnedRect(from), turnedRect(to)] : [from, to];
  const [y1, y2] = [Math.round(a.y + a.height / 2), Math.round(b.y + b.height / 2)];

  const way = (side: -1 | 1): readonly Point[] => {
    const edge = (rect: Rect) => (side < 0 ? rect.x : rect.x + rect.width);
    const beyond = (x: number, rect: Rect) =>
      side < 0 ? Math.min(x, edge(rect) - CLEARANCE) : Math.max(x, edge(rect) + CLEARANCE);
    let x = beyond(beyond(side < 0 ? Infinity : -Infinity, a), b);
    for (;;) {
      const channel = [
        { x, y: y1 },
        { x, y: y2 },
      ].map(turn);
      const inWay = [...crossed(channel, obstacles)].map((r) => (sideways ? turnedRect(r) : r));
      if (inWay.length === 0) break;
      x = inWay.reduce(beyond, x);
    }
    return [
      { x: edge(a), y: y1 },
      { x, y: y1 },
      { x, y: y2 },
      { x: edge(b), y: y2 },
    ].map(turn);
  };

  const [best] = [way(-1), way(1)]
    .map((points) => ({ points, through: crossed(points, obstacles).size }))
    .sort((p, q) => p.through - q.through || length(p.points) - length(q.points));
  return best!.through < through ? best!.points : line;
}
