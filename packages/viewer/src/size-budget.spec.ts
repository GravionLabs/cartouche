import { describe, expect, it } from 'vitest';
import { BUDGETS, overBudget } from '../scripts/size-budget.mjs';

describe('size budget', () => {
  it('fails a file that is over its budget or has none', () => {
    const budgets = { 'dist/a.js': 100 };
    expect(overBudget([{ file: 'dist/a.js', gzip: 100 }], budgets)).toEqual([]);
    expect(overBudget([{ file: 'dist/a.js', gzip: 101 }], budgets)).toHaveLength(1);
    expect(overBudget([{ file: 'dist/new.js', gzip: 1 }], budgets)).toHaveLength(1);
  });

  it('is set for the bundle', () => {
    expect(Object.keys(BUDGETS)).toEqual(['dist/cartouche-viewer.js']);
  });
});
