import { describe, expect, it } from 'vitest';
import { relationshipsOf, type Table } from './foreign-keys';
import type { Attribute } from './model';

const table = (id: string, attributes: Attribute[], uniqueKeys?: string[][]): Table => ({
  id,
  name: id,
  attributes,
  ...(uniqueKeys && { uniqueKeys }),
});

const column = (name: string, flags: Partial<Attribute> = {}): Attribute => ({
  name,
  type: '',
  ...flags,
});

const PARENT = table('p', [column('id', { key: true })]);

describe('relationshipsOf', () => {
  it.each([
    ['a column', [column('a')], [], ['a'], 'one', 'zero-or-many', false],
    [
      'an optional column',
      [column('a', { optional: true })],
      [],
      ['a'],
      'zero-or-one',
      'zero-or-many',
      false,
    ],
    ['a unique column', [column('a', { unique: true })], [], ['a'], 'one', 'zero-or-one', false],
    [
      'a unique key over the columns',
      [column('a'), column('b', { optional: true })],
      [['b', 'a']],
      ['a', 'b'],
      'zero-or-one',
      'zero-or-one',
      false,
    ],
    ['the primary key', [column('a', { key: true })], [], ['a'], 'one', 'zero-or-one', true],
    [
      'a part of the primary key',
      [column('a', { key: true }), column('b', { key: true })],
      [],
      ['a'],
      'one',
      'zero-or-many',
      true,
    ],
    [
      'a column in and one outside the primary key',
      [column('a', { key: true }), column('b')],
      [],
      ['a', 'b'],
      'one',
      'zero-or-many',
      false,
    ],
  ])('gives the cardinalities of %s', (_, attributes, unique, columns, from, to, identifying) => {
    const [relationship] = relationshipsOf(
      [PARENT, table('c', attributes, unique)],
      [{ table: 'c', columns, references: 'p' }],
    );

    expect(relationship).toEqual({
      id: 'p-c',
      from: 'p',
      to: 'c',
      ...(identifying && { identifying }),
      cardinality: { from, to },
    });
  });

  it('gives a key that is said twice one relationship, without a label', () => {
    const key = { table: 'c', columns: ['a'], references: 'p' };

    const relationships = relationshipsOf([PARENT, table('c', [column('a')])], [key, key]);

    expect(relationships.map(({ label }) => label)).toEqual([undefined]);
  });

  it('keeps ids and labels apart for keys of two tables to each other', () => {
    const relationships = relationshipsOf(
      [table('a', [column('x')]), table('b', [column('x'), column('y')])],
      [
        { table: 'a', columns: ['x'], references: 'b' },
        { table: 'b', columns: ['x'], references: 'a' },
        { table: 'b', columns: ['y'], references: 'a' },
      ],
    );

    expect(relationships.map(({ id, label }) => [id, label])).toEqual([
      ['b-a', 'x'],
      ['a-b', 'x-2'],
      ['a-b-2', 'y'],
    ]);
  });

  it('leaves a key to an unknown table out', () => {
    expect(relationshipsOf([PARENT], [{ table: 'p', columns: ['id'], references: 'q' }])).toEqual(
      [],
    );
  });
});
