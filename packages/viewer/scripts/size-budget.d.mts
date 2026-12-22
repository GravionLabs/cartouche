export const BUDGETS: Readonly<Record<string, number>>;
export function overBudget(
  sizes: readonly { file: string; gzip: number }[],
  budgets?: Readonly<Record<string, number>>,
): string[];
