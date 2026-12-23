// Timing for the benchmarks (*.perf.ts); docs/specs/performance-budgets.md holds the budgets.

// The package is typed without DOM and Node; both have these two.
declare const performance: { now(): number };
declare const console: { log(line: string): void };

/** Share of a budget above which a benchmark warns, while it still passes. */
export const WARN_AT = 0.7;

export interface MeasureOptions {
  /** Timed runs; the median of them is the result. */
  readonly runs?: number;
  /** Runs before the timed ones, so that compilation and caches are not measured. */
  readonly warmup?: number;
  readonly now?: () => number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** The median time of `fn` in milliseconds. */
export function measure(
  fn: () => unknown,
  { runs = 5, warmup = 2, now = () => performance.now() }: MeasureOptions = {},
): number {
  for (let i = 0; i < warmup; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = now();
    fn();
    times.push(now() - start);
  }
  return median(times);
}

/**
 * Prints one `perf:` line with the number and throws when it is over the budget. Above
 * {@link WARN_AT} of the budget it also prints a warning that GitHub shows on the run.
 */
export function expectWithinBudget(
  name: string,
  measured: number,
  budget: number,
  print: (line: string) => void = (line) => console.log(line),
): void {
  const shown = `${measured < 10 ? measured.toFixed(1) : Math.round(measured)} ms`;
  const share = measured / budget;
  const percent = `${Math.round(share * 100)}%`;
  print(`perf: ${name}: ${shown} (budget ${budget} ms)`);
  if (share > 1) {
    throw new Error(`${name} took ${shown}, over its budget of ${budget} ms (${percent})`);
  }
  if (share > WARN_AT) {
    print(
      `::warning title=Performance::${name} took ${shown}, ${percent} of its ${budget} ms budget`,
    );
  }
}
