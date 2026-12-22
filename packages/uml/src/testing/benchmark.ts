// The benchmarks of one kind of diagram; the *.perf.ts files name the sizes and budgets.

import type { DiagramKind, DiagramLayout } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { expectWithinBudget, measure } from './perf';

export const OPERATIONS = ['parse', 'serialize', 'validate', 'layout', 'svg'] as const;
export const EXPORTS = ['mermaid', 'markdown'] as const;

/** Milliseconds by operation. */
export type Budgets = Readonly<Record<(typeof OPERATIONS)[number], number>> &
  Partial<Readonly<Record<(typeof EXPORTS)[number], number>>>;

/** Measures the core functions of a kind, and its exporters where a budget is given. */
export function benchmark<T, L extends DiagramLayout>(
  kind: DiagramKind<T, L>,
  size: string,
  model: T,
  budgets: Budgets,
): void {
  describe(`${kind.label}, ${size}`, () => {
    const text = kind.serialize(model);
    const run: Record<(typeof OPERATIONS)[number], () => unknown> = {
      parse: () => kind.parse(text),
      serialize: () => kind.serialize(model),
      validate: () => kind.validate(model),
      layout: () => kind.layout(model),
      svg: () => kind.svg(model, {}),
    };
    const check = (name: string, fn: () => unknown, budget: number): void =>
      expectWithinBudget(`${kind.id}, ${size}: ${name}`, measure(fn), budget);

    for (const name of OPERATIONS) {
      it(`${name} is within its budget`, () => {
        expect(() => check(name, run[name], budgets[name])).not.toThrow();
      });
    }
    for (const name of EXPORTS) {
      const budget = budgets[name];
      if (budget === undefined) continue;
      it(`${name} is within its budget`, () => {
        const exporter = kind.exporters.find(({ id }) => id === name)!;
        const run = () => exporter.export(model, { baseName: 'large' });
        expect(() => check(name, run, budget)).not.toThrow();
      });
    }
  });
}
