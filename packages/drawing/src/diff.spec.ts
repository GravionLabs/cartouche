import { describe, expect, it } from 'vitest';
import { changed, content, fieldChanges, merge, pair } from './index';

describe('the helpers of a comparison', () => {
  it('lists the fields that differ, unset ones as null', () => {
    expect(fieldChanges({ a: 1, b: 2 }, { a: 1, c: 3 })).toEqual([
      { field: 'b', old: 2, new: null },
      { field: 'c', old: null, new: 3 },
    ]);
  });

  it('has no changed entry without a differing field', () => {
    expect(changed('class', 'Order', 'o', [])).toEqual([]);
  });

  it('pairs repeated keys in their order', () => {
    expect(pair(['a1', 'a2', 'b1'], ['a3', 'c1'], (value) => value[0]!)).toEqual({
      removed: ['a2', 'b1'],
      added: ['c1'],
      kept: [['a1', 'a3']],
    });
  });

  it('puts what was removed back after the entry it followed', () => {
    const removed = (value: string) => (value === 'b' ? value : undefined);
    const kept = (value: string) => (value === 'a' ? value : undefined);
    expect(merge(['a', 'c'], ['a', 'b'], kept, removed)).toEqual(['a', 'b', 'c']);
  });

  it('takes equal values for equal whatever the order of their fields', () => {
    expect(content({ a: 1, b: 2 })).toBe(content({ b: 2, a: 1 }));
  });
});
