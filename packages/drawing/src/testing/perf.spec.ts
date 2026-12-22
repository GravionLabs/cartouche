import { describe, expect, it } from 'vitest';
import { expectWithinBudget, measure } from './perf';

describe('measure', () => {
  it('takes the median of the timed runs, after the warm-up runs', () => {
    // How long each run takes; the two warm-up runs are slow.
    const durations = [900, 900, 5, 1, 100, 3, 4];
    let time = 0;
    let run = 0;
    const median = measure(() => (time += durations[run++]!), { now: () => time });
    expect(run).toBe(7);
    expect(median).toBe(4);
  });
});

describe('expectWithinBudget', () => {
  const lines = (measured: number): string[] => {
    const printed: string[] = [];
    expectWithinBudget('parse', measured, 100, (line) => printed.push(line));
    return printed;
  };

  it('prints one line with the number', () => {
    expect(lines(70)).toEqual(['perf: parse: 70 ms (budget 100 ms)']);
  });

  it('warns above 70 % of the budget', () => {
    expect(lines(71)[1]).toBe(
      '::warning title=Performance::parse took 71 ms, 71% of its 100 ms budget',
    );
    expect(lines(100)).toHaveLength(2);
  });

  it('fails above the budget', () => {
    expect(() => lines(101)).toThrow('parse took 101 ms, over its budget of 100 ms (101%)');
  });
});
