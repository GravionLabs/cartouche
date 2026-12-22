// The geometry of the lines of a canvas, apart from the component so that it can be tested.
import {
  CalculateSegmentLineData,
  createSegmentLinePath,
  EFConnectionConnectableSide,
  type IFConnectionBuilder,
} from '@foblex/flow';
import type { CanvasPoint } from './canvas-model';

/** The type of the connections of a canvas: the given route, or a simple one while it is stale. */
export const ROUTED = 'cx-routed';

/** How far an end may be from its place in the route, which rounding in the browser moves. */
const TOLERANCE = 2;

/**
 * The route comes in as the waypoints of the connection, ends included. It holds as long as f-flow
 * finds the ends where the route has them.
 */
export function routedBuilder(radius: number): IFConnectionBuilder {
  const segments = new CalculateSegmentLineData();
  return {
    handle(request) {
      const { source, target, waypoints } = request;
      const near = (a: CanvasPoint, b: CanvasPoint | undefined) =>
        b !== undefined && Math.abs(a.x - b.x) <= TOLERANCE && Math.abs(a.y - b.y) <= TOLERANCE;
      if (!near(source, waypoints[0]) || !near(target, waypoints.at(-1))) {
        return segments.handle({ ...request, radius, waypoints: [] });
      }
      const points = waypoints.map(({ x, y }) => ({ x, y }));
      return {
        path: createSegmentLinePath(points, radius),
        penultimatePoint: points[points.length - 2]!,
        secondPoint: points[1]!,
        points,
        candidates: [],
        waypointHandles: [],
      };
    },
  };
}

/** The side of its node an end of a route leaves from, going to the next point of the route. */
export function sideOf(end: CanvasPoint, next: CanvasPoint): EFConnectionConnectableSide {
  if (Math.abs(next.x - end.x) > Math.abs(next.y - end.y)) {
    return next.x > end.x ? EFConnectionConnectableSide.RIGHT : EFConnectionConnectableSide.LEFT;
  }
  return next.y > end.y ? EFConnectionConnectableSide.BOTTOM : EFConnectionConnectableSide.TOP;
}

/**
 * Where a point lies beside a line: the share of the length up to the nearest point of the line, and
 * the way from there to the point. A text placed like this stays with its line when that changes.
 */
export function alongRoute(
  route: readonly CanvasPoint[],
  point: CanvasPoint,
): { position: number; dx: number; dy: number } {
  let best = { distance: Infinity, at: 0, dx: 0, dy: 0 };
  let length = 0;
  for (let i = 1; i < route.length; i++) {
    const from = route[i - 1]!;
    const to = route[i]!;
    const size = Math.hypot(to.x - from.x, to.y - from.y);
    if (size === 0) continue;
    const tangent = { x: (to.x - from.x) / size, y: (to.y - from.y) / size };
    const along = Math.min(
      size,
      Math.max(0, (point.x - from.x) * tangent.x + (point.y - from.y) * tangent.y),
    );
    const dx = point.x - (from.x + along * tangent.x);
    const dy = point.y - (from.y + along * tangent.y);
    const distance = Math.hypot(dx, dy);
    if (distance < best.distance) best = { distance, at: length + along, dx, dy };
    length += size;
  }
  return { position: length === 0 ? 0 : best.at / length, dx: best.dx, dy: best.dy };
}
