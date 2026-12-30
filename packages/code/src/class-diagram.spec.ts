import { describe, expect, it } from 'vitest';
import { classDiagramOf, type ReadFile } from './class-diagram';
import type { CodeName, CodeType } from './model';

const named = (name: string, ...typeParameters: string[]): CodeName => ({ name, typeParameters });

function type(name: string, rest: Partial<CodeType> = {}): CodeType {
  return {
    names: [named(name)],
    abstract: false,
    partial: false,
    values: [],
    bases: [],
    imports: [],
    public: false,
    members: [],
    unread: [],
    line: 1,
    offset: 0,
    ...rest,
  };
}

const file = (path: string, ...types: CodeType[]): ReadFile => ({
  path,
  model: { types, notes: [] },
});

const OPTIONS = { name: 'Shop', maxTypes: 200 };

describe('classDiagramOf', () => {
  it('gives classes and packages the ids of ADR 0993, sorted by code units', () => {
    const { diagram, warnings } = classDiagramOf(
      [
        file(
          'a.cs',
          type('b'),
          type('Order', { namespace: 'Shop.Sales', stereotype: 'record', abstract: true }),
          type('', { namespace: 'Shop', names: [named('Page', 'T', 'U'), named('Item')] }),
          type('Z'),
          type('State', {
            stereotype: 'enumeration',
            values: ['On', 'Off', 'On'].map((name, offset) => ({ name, offset })),
          }),
        ),
      ],
      OPTIONS,
    );
    expect(warnings).toEqual([]);
    const members = { attributes: [], methods: [] };
    expect(diagram).toEqual({
      kind: 'class-diagram',
      version: 1,
      name: 'Shop',
      packages: [
        { id: 'namespace:Shop', name: 'Shop' },
        { id: 'namespace:Shop.Sales', name: 'Shop.Sales' },
      ],
      classes: [
        { id: 'Shop.Page~2+Item', name: 'Page<T, U>.Item', package: 'namespace:Shop', ...members },
        {
          id: 'Shop.Sales.Order',
          name: 'Order',
          package: 'namespace:Shop.Sales',
          stereotype: 'record',
          abstract: true,
          ...members,
        },
        {
          id: 'State',
          name: 'State',
          stereotype: 'enumeration',
          values: ['On', 'Off'],
          ...members,
        },
        { id: 'Z', name: 'Z', ...members },
        { id: 'b', name: 'b', ...members },
      ],
      relations: [],
    });
  });

  it('joins the parts of a type; one abstract part makes it abstract', () => {
    const { diagram, warnings } = classDiagramOf(
      [
        file('a.cs', type('A', { partial: true })),
        file('b.cs', type('A', { partial: true, abstract: true })),
      ],
      OPTIONS,
    );
    expect(diagram.classes).toMatchObject([{ id: 'A', abstract: true }]);
    expect(warnings).toEqual([]);
  });

  it.each([
    ['neither is partial', {}, {}],
    ['only the first is partial', { partial: true }, {}],
    ['only the second is partial', {}, { partial: true }],
    ['they are of different sorts', { partial: true }, { partial: true, stereotype: 'struct' }],
  ])('leaves out a second type of the same name when %s', (_, first, second) => {
    const { diagram, warnings } = classDiagramOf(
      [
        file('a.cs', type('A', { line: 3, ...first })),
        file('b.cs', type('A', { line: 7, ...second })),
      ],
      OPTIONS,
    );
    expect(diagram.classes).toHaveLength(1);
    expect(diagram.classes[0]).not.toHaveProperty('stereotype');
    expect(warnings).toEqual([
      {
        path: 'b.cs',
        line: 7,
        message: 'A second type "A" is left out: b.cs:7 is no part of the one in a.cs:3',
      },
    ]);
  });

  it('keeps apart types that differ in namespace, outer type or number of type parameters', () => {
    const { diagram } = classDiagramOf(
      [
        file(
          'a.cs',
          type('A'),
          type('A', { namespace: 'N' }),
          type('', { names: [named('A', 'T')] }),
          type('', { names: [named('A'), named('A')] }),
        ),
      ],
      OPTIONS,
    );
    expect(diagram.classes.map(({ id }) => id)).toEqual(['A', 'A+A', 'A~1', 'N.A']);
  });

  it('counts the types after joining their parts', () => {
    const files = [
      file('a.cs', type('A', { partial: true }), type('B')),
      file('b.cs', type('A', { partial: true })),
    ];
    expect(classDiagramOf(files, { name: 'x', maxTypes: 2 }).diagram.classes).toHaveLength(2);
    expect(() => classDiagramOf(files, { name: 'x', maxTypes: 1 })).toThrow(
      'The files declare 2 types, and a diagram takes at most 1. Choose fewer files, or raise the limit.',
    );
  });
});
