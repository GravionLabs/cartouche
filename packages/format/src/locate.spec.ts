import { describe, expect, it } from 'vitest';
import { hasYamlComments, locatePath, pathAt } from '@gravionlabs/cartouche-format';

const text = [
  'name: A',
  'items:',
  '  - { id: a }',
  '  - id: b',
  '    size: &s 12',
  'copy: *s',
  '',
].join('\n');

describe('locatePath', () => {
  it('gives the range of a value', () => {
    expect(locatePath(text, ['items', 0, 'id'])).toEqual({
      line: 3,
      column: 11,
      endLine: 3,
      endColumn: 12,
    });
    expect(locatePath(text, ['items', 1, 'id'])).toMatchObject({ line: 4, column: 9 });
  });

  it('gives the whole document for the empty path', () => {
    expect(locatePath(text, [])).toMatchObject({ line: 1, column: 1 });
  });

  it('places a missing value at the closest one that exists', () => {
    expect(locatePath(text, ['items', 0, 'name'])).toMatchObject({ line: 3, column: 5 });
    expect(locatePath(text, ['items', 9])).toMatchObject({ line: 3, column: 3 });
    expect(locatePath(text, ['name', 'first'])).toMatchObject({ line: 1, column: 7 });
  });

  it('stops at an alias', () => {
    expect(locatePath(text, ['copy', 'deeper'])).toMatchObject({ line: 6, column: 7 });
  });

  it('gives nothing for a text that cannot be read, or an empty one', () => {
    expect(locatePath('a: [', ['a'])).toBeNull();
    expect(locatePath('['.repeat(100_000), ['a'])).toBeNull();
    expect(locatePath('', ['a'])).toBeNull();
  });
});

describe('pathAt', () => {
  const text = 'name: x\nitems:\n  - id: a\n    tags: [t, u]\n  - id: b\n';

  it.each([
    [1, 7, ['name']],
    [3, 1, ['items', 0, 'id']],
    [3, 9, ['items', 0, 'id']],
    [4, 16, ['items', 0, 'tags', 1]],
    [5, 3, ['items', 1, 'id']],
    [9, 1, []],
  ])('finds what is at line %i, column %i', (line, column, path) => {
    expect(pathAt(text, line, column)).toEqual(path);
  });

  it('has no path in a text that cannot be read', () => {
    expect(pathAt('a: [', 1, 1)).toBeNull();
  });
});

describe('hasYamlComments', () => {
  it.each(['# a\nb: 1', 'b: 1 # a', 'b: [1, # a\n 2]', 'b: |\n  text\n# a\n', 'b: [\n# a'])(
    'finds the comment in %j',
    (text) => expect(hasYamlComments(text)).toBe(true),
  );

  it.each(['b: 1', "b: '# a'", 'b: a#1', 'b: |\n  # text\n', ''])('finds none in %j', (text) =>
    expect(hasYamlComments(text)).toBe(false),
  );
});
