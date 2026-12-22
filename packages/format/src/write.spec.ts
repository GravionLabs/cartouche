import { describe, expect, it } from 'vitest';
import { omitUnset, readYaml, writeYaml } from '@gravionlabs/cartouche-format';

describe('writeYaml', () => {
  it('keeps the order, wraps no line and ends with one line break', () => {
    const long = 'word '.repeat(40).trim();
    expect(writeYaml({ b: 1, a: [long] })).toBe(`b: 1\na:\n  - ${long}\n`);
  });

  it('writes a value used twice twice', () => {
    const shared = { x: 1 };
    expect(writeYaml({ a: shared, b: shared })).toBe('a:\n  x: 1\nb:\n  x: 1\n');
  });

  it('writes what reads back the same', () => {
    const value = { a: 'yes', b: '1', c: 'null', d: ' x ', e: 'two\nlines', f: '*x', g: -1.5 };
    expect(readYaml(writeYaml(value))).toEqual(value);
  });
});

describe('omitUnset', () => {
  it('leaves out unset and empty fields and keeps the order of the rest', () => {
    const result = omitUnset({ z: 0, a: undefined, b: '', c: [], d: {}, y: false, x: null });
    expect(Object.entries(result)).toEqual([
      ['z', 0],
      ['y', false],
      ['x', null],
    ]);
  });
});
