import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RectIndex, overlaps } from './rect-index';

const at = fc.integer({ min: -1500, max: 1500 });
const length = fc.integer({ min: 0, max: 900 });
const rect = fc.record({ x: at, y: at, width: length, height: length });

// Also far off and very large, as positions in a file can be.
const farAt = fc.oneof(at, fc.constantFrom(-1e300, -1e9, 1e9, 1e12, 1e300));
const farLength = fc.oneof(length, fc.constantFrom(1e9, 1e300));
const farRect = fc.record({ x: farAt, y: farAt, width: farLength, height: farLength });

describe('RectIndex', () => {
  it.each([
    ['near', rect],
    ['near and far', farRect],
  ])('finds what a look at every rectangle finds, %s', (_, any) => {
    fc.assert(
      fc.property(fc.array(any, { maxLength: 30 }), any, (rects, box) => {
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
