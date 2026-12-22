import { describe, expect, it } from 'vitest';
import { PNG_MAX_SIDE, pngScale } from './png-size';

describe('pngScale', () => {
  it('is two while the picture stays within the limit', () => {
    expect(pngScale(100, 40)).toBe(2);
    expect(pngScale(PNG_MAX_SIDE / 2, 100)).toBe(2);
  });

  it('brings the longest side to the limit, whichever it is', () => {
    expect(PNG_MAX_SIDE).toBe(16_384);
    expect(pngScale(32_768, 100)).toBe(0.5);
    expect(pngScale(100, 32_768)).toBe(0.5);
    expect(pngScale(95_038, 17_834) * 95_038).toBeCloseTo(PNG_MAX_SIDE);
  });
});
