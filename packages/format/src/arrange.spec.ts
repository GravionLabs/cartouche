import { describe, expect, it } from 'vitest';
import { alignedPlaces, distributedPlaces, placesBeside, placesFor, unionRects } from './arrange';

const box = (x: number, y: number) => ({ x, y, width: 100, height: 50 });
const rects = [box(0, 0), box(150, 200), box(500, 90)];

describe('arranging boxes', () => {
  it('aligns to an edge or the middle, in the order given', () => {
    expect(alignedPlaces(rects, 'right').map((p) => p.x)).toEqual([500, 500, 500]);
    expect(alignedPlaces(rects, 'middle').map((p) => p.y)).toEqual([100, 100, 100]);
    expect(alignedPlaces(rects, 'middle').map((p) => p.x)).toEqual([0, 150, 500]);
  });

  it('distributes with equal gaps between the outermost edges', () => {
    expect(distributedPlaces(rects, 'across').map((p) => p.x)).toEqual([0, 250, 500]);
  });

  it('places beside, past what is in the way', () => {
    expect(placesBeside(box(0, 0), box(0, 0), [box(0, 0), box(140, 0)])[0]).toEqual(box(280, 0));
  });

  it.each([
    ['top-bottom', [box(0, 90), box(140, 0), box(-140, 0), box(0, -90)]],
    ['bottom-top', [box(0, -90), box(140, 0), box(-140, 0), box(0, 90)]],
    ['left-right', [box(140, 0), box(0, 90), box(0, -90), box(-140, 0)]],
    ['right-left', [box(-140, 0), box(0, 90), box(0, -90), box(140, 0)]],
  ] as const)('places beside in the order of a flow that runs %s', (direction, places) => {
    expect(placesBeside(box(0, 0), box(0, 0), [box(0, 0)], { direction })).toEqual(places);
  });

  it('places around the middle, and beside originals only where it fits', () => {
    expect(placesFor(box(0, 0), [], undefined, { x: 300, y: 100 })[0]).toEqual(box(250, 75));
    expect(placesFor(box(0, 0), [box(0, 0)], box(0, 0), undefined, (r) => r.y > 0)).toEqual([
      box(0, 90),
    ]);
    expect(unionRects(rects)).toEqual({ x: 0, y: 0, width: 600, height: 250 });
  });
});
