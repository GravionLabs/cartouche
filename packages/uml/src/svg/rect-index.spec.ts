import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RectIndex, overlaps } from './rect-index';

const at = fc.integer({ min: -1500, max: 1500 });
const length = fc.integer({ min: 0, max: 900 });
const rect = fc.record({ x: at, y: at, width: length, height: length });

describe('RectIndex', () => {
  it('finds what a look at every rectangle finds', () => {
    fc.assert(
      fc.property(fc.array(rect, { maxLength: 30 }), rect, (rects, box) => {
        const index = new RectIndex(rects);
        const hit = rects.filter((r) => overlaps(box, r));
        const found = new Set<(typeof rects)[number]>();
        index.collect(box, found);
        expect(index.overlaps(box)).toBe(hit.length > 0);
        expect(found).toEqual(new Set(hit));
      }),
      { numRuns: 500 },
    );
  });
});
