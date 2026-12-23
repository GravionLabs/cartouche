/** The most that each built file may weigh, in bytes after gzip. */
export const BUDGETS = {
  'dist/cartouche-viewer.js': 114_000,
};

/**
 * Why the build fails: one line for each file that is over its budget or has none.
 *
 * @param {readonly { file: string, gzip: number }[]} sizes
 * @param {Readonly<Record<string, number>>} [budgets]
 */
export function overBudget(sizes, budgets = BUDGETS) {
  return sizes.flatMap(({ file, gzip }) => {
    const budget = budgets[file];
    if (budget === undefined) return [`${file} has no size budget.`];
    return gzip > budget ? [`${file} is ${gzip} B gzip, over its budget of ${budget} B.`] : [];
  });
}
