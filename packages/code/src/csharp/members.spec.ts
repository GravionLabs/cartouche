import { parseClassDiagram, serializeClassDiagram } from '@gravionlabs/cartouche-uml';
import { beforeAll, describe, expect, it } from 'vitest';
import { type ImportCodeOptions, importCode, type ImportedCode } from '../import';
import { LANGUAGES } from '../languages';
import type { CodeParser } from '../parser';
import { loadTestParser } from '../testing-parser';

let parser: CodeParser;
beforeAll(async () => {
  parser = await loadTestParser(LANGUAGES[0]!);
});

const load = () => Promise.resolve(parser);

const run = (source: string, options: Partial<ImportCodeOptions> = {}): Promise<ImportedCode> =>
  importCode([{ path: 'a.cs', content: source }], { name: 'x', ...options }, load);

/** The members of the class with an id, each as one line, e.g. `+static Name: int`. */
async function members(source: string, id = 'A', options: Partial<ImportCodeOptions> = {}) {
  const { diagram } = await run(source, options);
  const type = diagram.classes.find((c) => c.id === id)!;
  const marks = (m: { visibility: string; static?: boolean; abstract?: boolean }) =>
    `${m.visibility}${m.static ? 'static ' : ''}${m.abstract ? 'abstract ' : ''}`;
  return [
    ...type.attributes.map((a) => `${marks(a)}${a.name}: ${a.type}`),
    ...type.methods.map(
      (m) => `${marks(m)}${m.name}(${m.params})${m.returns ? `: ${m.returns}` : ''}`,
    ),
  ];
}

describe('importCode, members of C#', () => {
  it('reads fields, constants, properties and events as attributes, in the order of the code', async () => {
    const source = `class A {
      int a, b = 2;
      const string C = "x";
      public int D { get; private set; } = 1;
      public event Action E, F;
      public event Action G { add {} remove {} }
      public int H => 1;
      unsafe fixed byte I[8];
      int IShop.J { get; }
    }`;

    expect(await members(source)).toEqual([
      '-a: int',
      '-b: int',
      '-static C: string',
      '+D: int',
      '+E: Action',
      '+F: Action',
      '+G: Action',
      '+H: int',
      '-I: byte[8]',
      '-IShop.J: int',
    ]);
  });

  it('reads methods and constructors with their parameters and what they return', async () => {
    const source = `class A {
      public A(int id, string name = "") : base() {}
      static A() {}
      public Order Find(ref int id, this List<int> list, params string[] rest) => null;
      public T Get<T, U>() where T : new() => new();
      void IShop.Buy() {}
      (int a, string b) Pair() => default;
    }`;

    expect(await members(source)).toEqual([
      '+A(id: int, name: string)',
      '-static A()',
      '+Find(id: int, list: List<int>, rest: string[]): Order',
      '+Get<T, U>(): T',
      '-IShop.Buy(): void',
      '-Pair(): (int a, string b)',
    ]);
  });

  it.each([
    ['public', '+'],
    ['private', '-'],
    ['protected', '#'],
    ['protected internal', '#'],
    ['private protected', '#'],
    ['internal', '~'],
    ['', '-'],
  ])('gives a member that is "%s" the visibility %s', async (modifiers, visibility) => {
    const source = `class A { ${modifiers} int X; ${modifiers} void M() {} }`;

    expect(await members(source)).toEqual([`${visibility}X: int`, `${visibility}M(): void`]);
  });

  it.each(['struct', 'record'])('gives a member of a %s without a modifier "-"', async (word) => {
    expect(await members(`${word} A { int X; }`)).toEqual(['-X: int']);
  });

  it('makes members of an interface public, and its methods without a body abstract', async () => {
    const source = `interface A {
      int P { get; }
      void Open();
      void Close() {}
      int Twice() => 2;
      static abstract void Make();
      static int Count() => 0;
      private void Help() {}
    }`;

    expect(await members(source)).toEqual([
      '+P: int',
      '+abstract Open(): void',
      '+Close(): void',
      '+Twice(): int',
      '+static abstract Make(): void',
      '+static Count(): int',
      '-Help(): void',
    ]);
  });

  it('marks static and abstract members', async () => {
    const source =
      'abstract class A { static int X; public abstract void M(); static void N() {} }';

    expect(await members(source)).toEqual([
      '-static X: int',
      '+abstract M(): void',
      '-static N(): void',
    ]);
  });

  it('writes types as in the code, on one line and without comments', async () => {
    const source = `class A {
      Dictionary<string, List<int?>[]>? Map;
      global::System.Int32[,] Grid;
      Dictionary<
        string, // the key
        int
      > Wrapped;
      unsafe delegate*<int, void> Pointer;
      void M(
        Dictionary<string,int /* n */> map) {}
    }`;

    expect(await members(source)).toEqual([
      '-Map: Dictionary<string, List<int?>[]>?',
      '-Grid: global::System.Int32[,]',
      '-Wrapped: Dictionary<string, int>',
      '-Pointer: delegate*<int, void>',
      '-M(map: Dictionary<string,int>): void',
    ]);
  });

  it('makes positional parameters of a record public attributes, unless declared again', async () => {
    const source = `record A(int X, [property: N] string? Y = null, params int[] Z) {
      internal string? Y { get; } = Y;
    }`;

    expect(await members(source)).toEqual(['+X: int', '+Z: int[]', '~Y: string?']);
    expect(await members('readonly record struct A(int X);')).toEqual(['+X: int']);
  });

  it('keeps a positional parameter out when another part of the record declares it', async () => {
    const source = 'partial record A(int X); partial record A { private int X { get; } = X; }';

    expect(await members(source)).toEqual(['-X: int']);
  });

  it('makes the parameters of a class or struct its constructor', async () => {
    expect(await members('class A(int id);')).toEqual(['+A(id: int)']);
    expect(await members('struct A(int id);')).toEqual(['+A(id: int)']);
  });

  it('leaves out operators, indexers and finalizers with one warning per type that counts them', async () => {
    const { diagram, warnings } = await run(`partial class A {
      public static A operator +(A a, A b) => a;
      public static implicit operator int(A a) => 0;
    }
    partial class A {
      public int this[int i] => i;
      ~A() {}
    }
    class B { public int this[int i] => i; }`);

    expect(diagram.classes.map(({ attributes, methods }) => [attributes, methods])).toEqual([
      [[], []],
      [[], []],
    ]);
    expect(warnings).toEqual([
      { path: 'a.cs', line: 1, message: '4 operators, indexers or finalizers of "A" are left out' },
      { path: 'a.cs', line: 9, message: '1 operator, indexer or finalizer of "B" is left out' },
    ]);
  });

  it('leaves out an extension block of C# 14 with a warning at its line', async () => {
    const source = `public static class A {
      extension(string s) {
        public int Len => 1;
        public bool Has(int a) => true;
      }
    #if X
      extension<T>(T item) { public void Use() {} }
    #endif
      public static int After;
    }`;

    const { warnings } = await run(source);

    const message = 'An extension block of "A" is left out: a class diagram has no place for it';
    expect(warnings).toEqual([
      { path: 'a.cs', line: 2, message },
      { path: 'a.cs', line: 7, message },
    ]);
    expect(await members(source)).toEqual(['+static After: int']);
  });

  it('gives each member of a condition and of a partial method once', async () => {
    const source = `partial class A {
      partial void On(int a);
    #if X
      public int P { get; }
      int Q;
    #else
      public int P { get; }
      long Q;
    #endif
      void M(int a) {}
      void M(ref int b) {}
    }
    partial class A { partial void On(int other) {} }`;

    expect(await members(source)).toEqual([
      '+P: int',
      '-Q: int',
      '-Q: long',
      '-On(a: int): void',
      '-M(a: int): void',
      '-M(b: int): void',
    ]);
  });

  it('puts the members of a partial class in the order of the paths of its files', async () => {
    const files = [
      { path: 'b.cs', content: 'partial class A { int second; }' },
      { path: 'a.cs', content: 'partial class A { int first; }' },
    ];

    const { diagram } = await importCode(files, { name: 'x' }, load);

    expect(diagram.classes[0]!.attributes.map(({ name }) => name)).toEqual(['first', 'second']);
  });

  it('reads what it can of broken code', async () => {
    const source = 'class A {\n int x;\n public void Run( { }\n public int = 3;\n int y;\n }';

    expect(await members(source)).toEqual(expect.arrayContaining(['-x: int', '-y: int']));
  });

  it('leaves out what is not public with publicOnly, also in types that are not', async () => {
    const source = `public class A {
        public int X; int y; protected int Z; internal void M() {} public void N() {}
        int this[int i] => i;
        public class Seen {}
        class Hidden { public class Deep {} }
      }
      class Internal { public class Nested {} }
      public interface I { void Open(); public class Inner {} class Default {} internal class Not {} }
      public partial class P {}
      partial class P {}
      enum E { One }`;

    const { diagram, warnings } = await run(source, { publicOnly: true });

    expect(diagram.classes.map(({ id }) => id)).toEqual([
      'A',
      'A+Seen',
      'I',
      'I+Default',
      'I+Inner',
      'P',
    ]);
    expect(await members(source, 'A', { publicOnly: true })).toEqual(['+X: int', '+N(): void']);
    expect(warnings).toEqual([]);
  });

  it('counts only the types that stay against the limit', async () => {
    const source = 'public class A {} class B {}';

    await expect(run(source, { publicOnly: true, maxTypes: 1 })).resolves.toBeDefined();
    await expect(run(source, { maxTypes: 1 })).rejects.toThrow('The files declare 2 types');
  });

  it('leaves out attributes and methods with withoutMembers, but not values', async () => {
    const source = `class A { int x; void M() {} int this[int i] => i; }
      enum E { One, Two }
      record R(int X);`;

    const { diagram, warnings } = await run(source, { withoutMembers: true });

    expect(diagram.classes).toEqual([
      { id: 'A', name: 'A', attributes: [], methods: [] },
      {
        id: 'E',
        name: 'E',
        stereotype: 'enumeration',
        values: ['One', 'Two'],
        attributes: [],
        methods: [],
      },
      { id: 'R', name: 'R', stereotype: 'record', attributes: [], methods: [] },
    ]);
    expect(warnings).toEqual([]);
  });

  it('writes a file that opens again with the same members', async () => {
    const { diagram } = await run(`interface A<T> { static abstract A<T>? Make(T[] a); }
      class B { public const string C = ""; (int, int) D; }`);

    expect(parseClassDiagram(serializeClassDiagram(diagram))).toEqual(diagram);
  });
});
