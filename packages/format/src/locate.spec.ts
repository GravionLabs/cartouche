import { describe, expect, it } from 'vitest';
import { locatePath } from '@gravionlabs/cartouche-format';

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
