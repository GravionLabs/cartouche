import { describe, expect, it } from 'vitest';
import { alternativeText, listed } from './alternative';

describe('alternativeText', () => {
  it('puts the description before the sentence, on one line', () => {
    expect(alternativeText({ description: ' Orders\n\nand\ttheir lines.\n' }, '1 class.')).toBe(
      'Orders and their lines. 1 class.',
    );
  });

  it('is the sentence without a description', () => {
    expect(alternativeText({}, '1 class.')).toBe('1 class.');
    expect(alternativeText({ description: '  \n' }, '1 class.')).toBe('1 class.');
  });
});

describe('listed', () => {
  it.each([
    [[], ''],
    [['a'], 'a'],
    [['a', 'b'], 'a and b'],
    [['a', 'b', 'c'], 'a, b and c'],
  ])('joins %j', (names, expected) => {
    expect(listed(names)).toBe(expected);
  });
});
