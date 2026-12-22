import { EFConnectionConnectableSide, type IFConnectionBuilderRequest } from '@foblex/flow';
import { alongRoute, routedBuilder, sideOf } from './connection-lines';

const ROUTE = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
];

const request = (source: { x: number; y: number }): IFConnectionBuilderRequest => ({
  source,
  sourceSide: 'right' as IFConnectionBuilderRequest['sourceSide'],
  target: ROUTE[2]!,
  targetSide: 'top' as IFConnectionBuilderRequest['targetSide'],
  radius: 0,
  offset: 0,
  waypoints: ROUTE,
});

describe('lines of a canvas', () => {
  it('draws the given route with rounded corners while its ends are in place', () => {
    const line = routedBuilder(8).handle(request({ x: 1, y: 0 }));

    expect(line.points).toEqual(ROUTE);
    expect(line.path).toMatch(/^M 0 0 L 92 0 Q 100 0 100 8 L /);
  });

  it('draws a line of its own once an end has moved away', () => {
    const line = routedBuilder(8).handle(request({ x: 0, y: 300 }));

    expect(line.points[0]).toEqual({ x: 0, y: 300 });
    expect(line.points.at(-1)).toEqual(ROUTE[2]);
    expect(line.points).not.toContainEqual(ROUTE[1]);
  });

  it('tells the side a line leaves from', () => {
    const at = { x: 0, y: 0 };
    expect(sideOf(at, { x: 9, y: 0 })).toBe(EFConnectionConnectableSide.RIGHT);
    expect(sideOf(at, { x: -9, y: 0 })).toBe(EFConnectionConnectableSide.LEFT);
    expect(sideOf(at, { x: 0, y: 9 })).toBe(EFConnectionConnectableSide.BOTTOM);
    expect(sideOf(at, { x: 0, y: -9 })).toBe(EFConnectionConnectableSide.TOP);
  });

  it('places a point by its share of the length and the way to it from there', () => {
    expect(alongRoute(ROUTE, { x: 50, y: 10 })).toEqual({ position: 0.25, dx: 0, dy: 10 });
    expect(alongRoute(ROUTE, { x: 90, y: 50 })).toEqual({ position: 0.75, dx: -10, dy: 0 });
    // Past the end of the line.
    expect(alongRoute(ROUTE, { x: 105, y: 130 })).toEqual({ position: 1, dx: 5, dy: 30 });
  });
});
