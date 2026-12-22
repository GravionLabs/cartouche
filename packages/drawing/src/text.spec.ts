import { describe, expect, it } from 'vitest';
import { textSize } from './text';

describe('textSize', () => {
  it('takes the longest line in width and every line in height', () => {
    expect(textSize('ab\nabcd')).toEqual({ width: 32, height: 36 });
  });

  it('counts code points', () => {
    expect(textSize('𝔸')).toEqual(textSize('A'));
  });
});
