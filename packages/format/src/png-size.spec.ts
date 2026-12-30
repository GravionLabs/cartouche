import { describe, expect, it } from 'vitest';
import { PNG_MAX_SIDE, PNG_SCALE, pngScale } from './png-size';

describe('pngScale', () => {
  it('is two while the picture stays within the limit', () => {
    expect(PNG_SCALE).toBe(2);
    expect(pngScale(100, 40)).toBe(2);
    expect(pngScale(PNG_MAX_SIDE / 2, 100)).toBe(2);
  });

  it('is the wanted scale while the picture stays within the limit', () => {
    expect(pngScale(100, 40, 0.5)).toBe(0.5);
    expect(pngScale(100, 40, 8)).toBe(8);
  });

  it('brings the longest side to the limit, whichever it is', () => {
    expect(PNG_MAX_SIDE).toBe(16_384);
    expect(pngScale(32_768, 100)).toBe(0.5);
    expect(pngScale(100, 32_768)).toBe(0.5);
    expect(pngScale(95_038, 17_834) * 95_038).toBeCloseTo(PNG_MAX_SIDE);
  });

  it('reduces a wanted scale that would pass the limit', () => {
    expect(pngScale(4_096, 100, 8)).toBe(4);
    expect(pngScale(100, 4_096, 5)).toBe(4);
  });
});
