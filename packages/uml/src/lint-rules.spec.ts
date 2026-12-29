// The lint rules page lists every code of each kind of this package with its severity, and no other code under the kind's heading.

import { describe, expect, it } from 'vitest';
import page from '../../../docs/guide/lint-rules.md?raw';
import { ACTIVITY_FINDING_SEVERITY } from './activity/validate';
import { CLASS_FINDING_SEVERITY } from './class/validate';
import { COMPONENT_FINDING_SEVERITY } from './component/validate';
import { DEPLOYMENT_FINDING_SEVERITY } from './deployment/validate';
import { SEQUENCE_FINDING_SEVERITY } from './sequence/validate';
import { STATE_FINDING_SEVERITY } from './state/validate';
import { USE_CASE_FINDING_SEVERITY } from './use-case/validate';

const KINDS: readonly (readonly [heading: string, severities: Record<string, string>])[] = [
  ['Class diagrams', CLASS_FINDING_SEVERITY],
  ['Sequence diagrams', SEQUENCE_FINDING_SEVERITY],
  ['State diagrams', STATE_FINDING_SEVERITY],
  ['Activity diagrams', ACTIVITY_FINDING_SEVERITY],
  ['Component diagrams', COMPONENT_FINDING_SEVERITY],
  ['Use case diagrams', USE_CASE_FINDING_SEVERITY],
  ['Deployment diagrams', DEPLOYMENT_FINDING_SEVERITY],
];

/** The rows of the page under a heading: the heading, the code and the severity of each. */
const rowsOfPage = (): { heading: string; code: string; severity: string }[] => {
  let heading = '';
  const rows: { heading: string; code: string; severity: string }[] = [];
  for (const line of page.split('\n')) {
    const title = /^## (.+)$/.exec(line);
    if (title) heading = title[1]!;
    const row = /^\| `([a-z-]+)` \| (error|warning|info) \| .+ \|$/.exec(line);
    if (row) rows.push({ heading, code: row[1]!, severity: row[2]! });
  }
  return rows;
};

const listed = rowsOfPage()
  .filter(({ heading }) => KINDS.some(([kind]) => kind === heading))
  .map(({ heading, code, severity }) => ({ key: `${heading} ${code}`, severity }));
const expected = KINDS.flatMap(([heading, severities]) =>
  Object.entries(severities).map(([code, severity]) => ({ key: `${heading} ${code}`, severity })),
);

describe('the lint rules page of the diagrams of this package', () => {
  it('lists each code of each kind', () => {
    const keys = new Set(listed.map(({ key }) => key));
    expect(expected.map(({ key }) => key).filter((key) => !keys.has(key))).toEqual([]);
  });

  it('lists no code that a kind does not have', () => {
    const keys = new Set(expected.map(({ key }) => key));
    expect(listed.map(({ key }) => key).filter((key) => !keys.has(key))).toEqual([]);
  });

  it('lists a code once', () => {
    const keys = listed.map(({ key }) => key);
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });

  it('gives each code the severity its kind uses', () => {
    const severityOf = new Map(expected.map(({ key, severity }) => [key, severity]));
    expect(
      listed
        .filter(
          ({ key, severity }) =>
            severityOf.get(key) !== undefined && severityOf.get(key) !== severity,
        )
        .map(({ key, severity }) => `${key}: ${severity}, expected ${severityOf.get(key)}`),
    ).toEqual([]);
  });
});
