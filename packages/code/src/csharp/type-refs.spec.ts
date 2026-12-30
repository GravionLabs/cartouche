import { describe, expect, it } from 'vitest';
import type { CodeTypeRef } from '../model';
import { typeRef } from './type-refs';

const plain = (...path: string[]): CodeTypeRef => ({ path, nullable: false, parts: [] });
const nothing = plain();

describe('typeRef', () => {
  it.each([
    ['Line', ['Line']],
    ['Shop.Order.Line', ['Shop', 'Order', 'Line']],
    ['Page<Order>.Item', ['Page~1', 'Item']],
    ['@event.@class', ['event', 'class']],
    ['V::Money', ['V', 'Money']],
    ['ref readonly Line', ['Line']],
    ['Line*', ['Line']],
  ])('reads the name of %s', (text, path) => {
    expect(typeRef(text)).toMatchObject({ path, nullable: false });
  });

  it('marks a name from the root', () => {
    expect(typeRef('global::Shop.Line')).toMatchObject({ path: ['Shop', 'Line'], absolute: true });
  });

  it.each(['int', 'string', 'object', 'void', ''])('has no name for "%s"', (text) => {
    expect(typeRef(text)).toEqual(nothing);
  });

  it.each(['Line?', 'Nullable<Line>', 'System.Nullable<Line>'])('%s may be empty', (text) => {
    expect(typeRef(text)).toEqual({ ...plain('Line'), nullable: true });
  });

  it.each([
    'List<Line>',
    'IReadOnlyList<Line>',
    'IEnumerable<Line>',
    'HashSet<Line>',
    'ImmutableArray<Line>',
    'System.Collections.Generic.List<Line>',
    'global::System.Collections.Generic.List<Line>',
    'List<Line>?',
    'Line[]',
    'Line[,]',
    'Line[][]',
    'Dictionary<Guid, Line>',
    'IReadOnlyDictionary<(int A, int B), Line>',
  ])('%s holds Line', (text) => {
    expect(typeRef(text).element).toEqual(plain('Line'));
  });

  it.each(['Line?[]', 'List<Line?>'])('%s holds a Line that may be empty', (text) => {
    expect(typeRef(text).element).toEqual({ ...plain('Line'), nullable: true });
  });

  it.each(['Page<Line>', 'Mine.List<Line>', 'List<A, B>', 'Dictionary<Line>', 'List'])(
    '%s is no collection',
    (text) => {
      expect(typeRef(text).element).toBeUndefined();
    },
  );

  it('reads type arguments and the types of a tuple', () => {
    expect(typeRef('Func<A, Task<B>>').parts.map(({ path }) => path)).toEqual([['A'], ['Task~1']]);
    expect(typeRef('(A First, B? Second)')).toEqual({
      ...nothing,
      parts: [plain('A'), { ...plain('B'), nullable: true }],
    });
  });

  it.each([
    'List<'.repeat(100_000),
    '('.repeat(100_000),
    `Line${'[]'.repeat(100_000)}`,
    'Dictionary<,>',
    'delegate*<int, void>',
    '>)]',
  ])('takes what is no type, or nested very deep, without an error', (text) => {
    expect(() => JSON.stringify(typeRef(text))).not.toThrow();
  });
});
