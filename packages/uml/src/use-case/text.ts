import type { UseCaseRelation } from './model';

/** What stands at the line of a relation: «include» or «extend», and below it its label. */
export function relationText({ kind, label }: UseCaseRelation): string {
  const keyword = kind === 'include' || kind === 'extend' ? `«${kind}»` : '';
  return [keyword, label ?? ''].filter(Boolean).join('\n');
}
