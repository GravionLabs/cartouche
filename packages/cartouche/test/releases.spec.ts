import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDocument } from '@gravionlabs/cartouche-format';
import { describe, expect, it } from 'vitest';
import { kindRegistry } from '../src/kinds';

// Files of published releases stay readable (ADR 0014). `testdata/v<version>/` is a release; its files are never
// edited (docs/releasing.md).

const testdata = fileURLToPath(new URL('../../../testdata', import.meta.url));
const releases = readdirSync(testdata).filter((name) => /^v\d+\.\d+\.\d+$/.test(name));

/** The kinds of 0.1.0. Every later release has them too. */
const KINDS = [
  'activity-diagram',
  'class-diagram',
  'component-diagram',
  'er-diagram',
  'sequence-diagram',
  'state-diagram',
  'use-case-diagram',
];

const read = (...path: string[]) => readFileSync(join(testdata, ...path), 'utf8');

it('has the files of release 0.1.0', () => {
  expect(releases).toContain('v0.1.0');
  expect(readdirSync(join(testdata, 'v0.1.0', 'files'))).toHaveLength(29);
});

describe.each(releases)('the files of release %s', (release) => {
  const files = readdirSync(join(testdata, release, 'files')).sort();

  it('have an expected text each, and cover every kind', () => {
    expect(readdirSync(join(testdata, release, 'expected')).sort()).toEqual(files);
    const kinds = files.map(
      (file) => openDocument(read(release, 'files', file), kindRegistry).kind.id,
    );
    expect([...new Set(kinds)]).toEqual(expect.arrayContaining(KINDS));
  });

  it.each(files)('%s is read without an error and written as expected', (file) => {
    const { kind, model } = openDocument(read(release, 'files', file), kindRegistry);

    expect(kind.validate(model).filter(({ severity }) => severity === 'error')).toEqual([]);
    expect(kind.serialize(model)).toBe(read(release, 'expected', file));
  });
});
