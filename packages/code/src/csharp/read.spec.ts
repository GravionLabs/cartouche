import { beforeAll, describe, expect, it } from 'vitest';
import { LANGUAGES } from '../languages';
import { type CodeModel, qualifiedName, shownName } from '../model';
import type { CodeParser } from '../parser';
import { loadTestParser } from '../testing-parser';
import { readCSharp } from './read';

let parser: CodeParser;
beforeAll(async () => {
  parser = await loadTestParser(LANGUAGES[0]!);
});

const read = (source: string): CodeModel => parser.parse(source, readCSharp);
const names = (source: string): string[] => read(source).types.map(qualifiedName);

describe('readCSharp', () => {
  it.each([
    ['class A {}', undefined],
    ['record A(int X);', 'record'],
    ['record class A;', 'record'],
    ['struct A {}', 'struct'],
    ['ref struct A {}', 'struct'],
    ['readonly record struct A(int X);', 'record struct'],
    ['interface A {}', 'interface'],
    ['enum A {}', 'enumeration'],
  ])('%s has the stereotype %s', (source, stereotype) => {
    expect(read(source).types).toMatchObject([{ stereotype, names: [{ name: 'A' }] }]);
  });

  it('reads the modifiers it needs, in any order', () => {
    const { types } = read(
      'public abstract partial class A {} partial class B {} sealed class C {}',
    );
    expect(types.map(({ abstract, partial }) => [abstract, partial])).toEqual([
      [true, true],
      [false, true],
      [false, false],
    ]);
  });

  it('reads the names of values without numbers, attributes and @', () => {
    const { types } = read(
      'enum A : byte { [X("Y")] One = 1, /* Two */ @default, Three = One + 2, }',
    );
    expect(types[0]?.values.map(({ name }) => name)).toEqual(['One', 'default', 'Three']);
  });

  it('joins the names of namespaces in each other and of types in each other', () => {
    expect(
      names(
        'namespace A . B /* c */ . @event { namespace C { class D { struct E { } } } } class F {}',
      ),
    ).toEqual(['F', 'A.B.event.C.D', 'A.B.event.C.D+E']);
  });

  it('puts all types of the file into a file-scoped namespace', () => {
    expect(names('using X;\nnamespace A.B;\nclass C {}\nclass D {}')).toEqual(['A.B.C', 'A.B.D']);
  });

  it('reads type parameters without variance, attributes and constraints', () => {
    const { types } = read('interface A<in T, [X] out U> where T : new() { class B<V> {} }');
    expect(types.map(shownName)).toEqual(['A<T, U>', 'A<T, U>.B<V>']);
    expect(types.map(qualifiedName)).toEqual(['A~2', 'A~2+B~1']);
  });

  it('says the line of the name', () => {
    expect(read('\n[X]\npublic\nclass A {}').types[0]?.line).toBe(4);
  });

  it('notes types that a class diagram has no place for, and reads what is in them', () => {
    const model = read(
      'class A {\n delegate void Changed<T>(T a);\n}\nunion Pet(Cat, Dog) { class B {} }',
    );
    expect(model.notes).toEqual([
      {
        line: 4,
        message: 'The union "Pet" is left out: a class diagram has no place for it',
      },
      {
        line: 2,
        message: 'The delegate "Changed" is left out: a class diagram has no place for it',
      },
    ]);
    expect(model.types.map(qualifiedName)).toEqual(['A', 'Pet+B']);
  });

  it('reads the types around a syntax error', () => {
    expect(names('class A { void M( { } }\nclass { }\nclass B {}')).toEqual(
      expect.arrayContaining(['B']),
    );
  });

  it('stops at 100 levels, once with a note', () => {
    const model = read(`${'class A {'.repeat(150)}${'}'.repeat(150)}`);
    expect(model.types).toHaveLength(101);
    expect(model.notes).toEqual([
      { line: 1, message: 'What is nested more than 100 levels deep is left out' },
    ]);
  });
});
