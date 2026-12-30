// The reading of C# with importCode, apart from the loading of the WebAssembly. Budgets in milliseconds:
// docs/specs/performance-budgets.md, which says how to set one.

import { expectWithinBudget } from '@gravionlabs/cartouche-format/testing/perf';
import { describe, expect, it } from 'vitest';
import { importCode, type CodeFile } from './import';
import { LANGUAGES } from './languages';
import { largeCSharp } from './testing/large-csharp';
import { loadTestParser } from './testing-parser';

/** Limits of the code reader: a diagram of 500 classes needs more than the default of 200. */
const MAX_TYPES = 500;

/** How many times the 50 classes the 500 classes may take: linear growth gives 10. */
const MOST = 24;

const RUNS = 5;
const WARMUP = 2;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * The median time of `fn` in milliseconds. The one of `measure` in `@gravionlabs/cartouche-format`
 * takes a function that returns a value, not a promise, and importCode is asynchronous.
 */
async function measureAsync(fn: () => Promise<unknown>): Promise<number> {
  for (let i = 0; i < WARMUP; i++) await fn();
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  return median(times);
}

describe('importing C#', () => {
  it('grows about linearly with the classes and is within its budgets', async () => {
    // The parser is loaded once, before any time is taken.
    const parser = await loadTestParser(LANGUAGES[0]!);
    const loadParser = async () => parser;
    const time = (count: number): Promise<number> => {
      const files: readonly CodeFile[] = [{ path: 'Large.cs', content: largeCSharp(count) }];
      return measureAsync(() =>
        importCode(files, { name: 'Large', maxTypes: MAX_TYPES }, loadParser),
      );
    };

    const at50 = await time(50);
    const at200 = await time(200);
    const at500 = await time(500);
    expectWithinBudget('import C#, 50 classes', at50, 50);
    expectWithinBudget('import C#, 200 classes', at200, 120);
    expectWithinBudget('import C#, 500 classes', at500, 300);
    expect(at500 / at50).toBeLessThan(MOST);
  });
});
