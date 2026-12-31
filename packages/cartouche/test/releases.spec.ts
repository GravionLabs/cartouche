import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDocument } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';

// Files of published releases stay readable (ADR 0014). `testdata/v<version>/` is a release; its files are never
// edited (docs/releasing.md).

const testdata = fileURLToPath(new URL('../../../testdata', import.meta.url));
const releases = readdirSync(testdata).filter((name) => /^v\d+\.\d+\.\d+$/.test(name));

/**
 * The kinds each release introduced. A release has the kinds of every release up to it, so a release that adds no
 * kind adds no entry. A kind added later than 0.1.0 is listed under the release that first had it.
 */
const KINDS_ADDED: Record<string, string[]> = {
  'v0.1.0': [
    'activity-diagram',
    'class-diagram',
    'component-diagram',
    'er-diagram',
    'sequence-diagram',
    'state-diagram',
    'use-case-diagram',
  ],
  'v0.3.0': ['c4-diagram', 'deployment-diagram', 'mindmap'],
  'v0.6.0': ['flowchart'],
  'v0.8.0': ['data-flow-diagram'],
};

/** `v1.2.3` as numbers, to compare releases in version order. */
const version = (release: string) => release.slice(1).split('.').map(Number);

/** The kinds a release had: those added by it and by every release before it. */
const kindsOf = (release: string) =>
  Object.entries(KINDS_ADDED)
    .filter(([added]) => compare(version(added), version(release)) <= 0)
    .flatMap(([, kinds]) => kinds);

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

const read = (...path: string[]) => readFileSync(join(testdata, ...path), 'utf8');

it('has the files of release 0.1.0', () => {
  expect(releases).toContain('v0.1.0');
  expect(readdirSync(join(testdata, 'v0.1.0', 'files'))).toHaveLength(29);
});

describe.each(releases)('the files of release %s', (release) => {
  const files = readdirSync(join(testdata, release, 'files')).sort();

  it('have an expected text each, a README, and cover the kinds of the release', () => {
    expect(readdirSync(join(testdata, release, 'expected')).sort()).toEqual(files);
    expect(existsSync(join(testdata, release, 'README.md'))).toBe(true);
    const kinds = files.map(
      (file) => openDocument(read(release, 'files', file), kindRegistry).kind.id,
    );
    expect([...new Set(kinds)]).toEqual(expect.arrayContaining(kindsOf(release)));
  });

  it.each(files)('%s is read without an error and written as expected', (file) => {
    const { kind, model } = openDocument(read(release, 'files', file), kindRegistry);

    expect(kind.validate(model).filter(({ severity }) => severity === 'error')).toEqual([]);
    expect(kind.serialize(model)).toBe(read(release, 'expected', file));
  });
});
