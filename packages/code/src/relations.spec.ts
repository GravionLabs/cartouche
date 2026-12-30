import { validateClassDiagram } from '@gravionlabs/cartouche-uml';
import { beforeAll, describe, expect, it } from 'vitest';
import { importCode, type ImportCodeOptions } from './import';
import { LANGUAGES } from './languages';
import type { CodeParser } from './parser';
import { loadTestParser } from './testing-parser';
import { csharpSamples } from './testing-samples';

let parser: CodeParser;
beforeAll(async () => {
  parser = await loadTestParser(LANGUAGES[0]!);
});

async function run(sources: string | readonly string[], options: Partial<ImportCodeOptions> = {}) {
  const files = [sources].flat().map((content, i) => ({ path: `${i}.cs`, content }));
  const result = await importCode(files, { name: 'Any', ...options }, () =>
    Promise.resolve(parser),
  );
  const { diagram } = result;
  return {
    ...result,
    ids: diagram.relations.map(({ id }) => id),
    messages: result.warnings.map(({ message }) => message),
    attributes: (id: string) =>
      diagram.classes.find((c) => c.id === id)!.attributes.map(({ name }) => name),
    errors: validateClassDiagram(diagram).filter(({ severity }) => severity !== 'info'),
  };
}

describe('relations of bases', () => {
  it.each([
    ['class Base {} class A : Base {}', 'A/inheritance/Base'],
    ['record Base; record A : Base;', 'A/inheritance/Base'],
    ['class IBase {} class A : IBase {}', 'A/inheritance/IBase'],
    ['interface Base {} class A : Base {}', 'A/realization/Base'],
    ['interface Base {} record A(int X) : Base;', 'A/realization/Base'],
    ['interface Base {} struct A : Base {}', 'A/realization/Base'],
    ['interface Base {} record struct A : Base;', 'A/realization/Base'],
    ['interface Base {} interface A : Base {}', 'A/inheritance/Base'],
    ['class Base<T> {} class A(int x) : Base<int>(x) {}', 'A/inheritance/Base~1'],
  ])('%s gives %s, by what the base is', async (source, id) => {
    const { ids, errors } = await run(source);
    expect({ ids, errors }).toEqual({ ids: [id], errors: [] });
  });

  it('takes no number type of an enumeration for a base', async () => {
    const { ids, messages } = await run('enum A : byte { X }');
    expect({ ids, messages }).toEqual({ ids: [], messages: [] });
  });

  it('names the bases outside of the files once per type, also of its parts', async () => {
    const { ids, warnings } = await run([
      'partial class A : Other, IDisposable {}',
      'partial class A : IDisposable {}\nclass B : List<A> {}',
    ]);
    expect(ids).toEqual([]);
    expect(warnings.map(({ path, message }) => [path, message])).toEqual([
      [
        '0.cs',
        'The bases "Other", "IDisposable" of "A" are not drawn: they are not in the given files',
      ],
      ['1.cs', 'The base "List<A>" of "B" is not drawn: it is not in the given files'],
    ]);
  });

  it('draws a base that several parts or type arguments name once', async () => {
    const { ids } = await run([
      'interface I<T> {} partial class A : I<int> {}',
      'partial class A : I<string> {}',
    ]);
    expect(ids).toEqual(['A/realization/I~1']);
  });

  it.each([
    ['class A : B {} class B : C {} class C : A {}', ['A/inheritance/B', 'B/inheritance/C'], 'C'],
    ['class A : A {}', [], 'A'],
    ['interface A : B {} interface B : A {}', ['A/inheritance/B'], 'B'],
  ])('drops the relation that closes a circle: %s', async (source, expected, at) => {
    const { ids, messages, errors } = await run(source);
    expect(ids).toEqual(expected);
    expect(errors).toEqual([]);
    expect(messages).toEqual([expect.stringContaining(`of "${at}" closes a circle`)]);
  });
});

describe('relations of fields and properties', () => {
  it('draws an association with the name of the member, which is no attribute then', async () => {
    const { diagram, attributes } = await run(
      'class B {} class A { B one; public B Two { get; } int n; }',
    );
    expect(diagram.relations).toEqual([
      {
        id: 'A/association/B/Two',
        kind: 'association',
        from: 'A',
        to: 'B',
        navigable: 'to',
        label: 'Two',
      },
      {
        id: 'A/association/B/one',
        kind: 'association',
        from: 'A',
        to: 'B',
        navigable: 'to',
        label: 'one',
      },
    ]);
    expect(attributes('A')).toEqual(['n']);
  });

  it.each([
    ['B', undefined],
    ['B?', '0..1'],
    ['Nullable<B>', '0..1'],
    ['B[]', '0..*'],
    ['B?[]?', '0..*'],
    ['List<B>', '0..*'],
    ['List<B?>?', '0..*'],
    ['IReadOnlyCollection<B>', '0..*'],
    ['List<List<B>>', '0..*'],
    ['Dictionary<string, B>', '0..*'],
    ['Dictionary<string, List<B>>', '0..*'],
  ])('a member of the type %s has the multiplicity %s', async (type, to) => {
    const { diagram } = await run(`class B {} class A { ${type} x; }`);
    expect(diagram.relations).toMatchObject([{ to: 'B' }]);
    expect(diagram.relations[0]!.multiplicity).toEqual(to && { to });
  });

  it.each(['Dictionary<B, int>', 'Func<B>', '(B, B)', 'int', 'Unknown'])(
    'a member of the type %s stays an attribute',
    async (type) => {
      const { ids, attributes } = await run(`class B {} class A { ${type} x; }`);
      expect({ ids, attributes: attributes('A') }).toEqual({ ids: [], attributes: ['x'] });
    },
  );

  it('takes a type of the files before a collection of the same name', async () => {
    const { ids } = await run('class B {} class List<T> {} class A { List<B> x; }');
    expect(ids).toEqual(['A/association/List~1/x']);
  });

  it('leads from a positional parameter of a record, and from a member to its own type', async () => {
    const { ids } = await run('record B; record A(B Item) { A? Next; }');
    expect(ids).toEqual(['A/association/A/Next', 'A/association/B/Item']);
  });

  it('does not take a type parameter for a type of the same name', async () => {
    const { ids } = await run('class T {} class A<T> { T x; List<T> y; void M<U>(U u) {} }');
    expect(ids).toEqual([]);
  });

  it('gives no id twice for the branches of a condition', async () => {
    const { ids, attributes } = await run(
      'class B {} class A {\n#if X\n B x;\n#else\n List<B> x;\n#endif\n }',
    );
    expect(ids).toEqual(['A/association/B/x']);
    expect(attributes('A')).toEqual([]);
  });

  it('keeps the relations without members', async () => {
    const source = 'class C {} class B {} class A : C { B x; void M(D d) {} } class D {}';
    const { ids, attributes } = await run(source, { withoutMembers: true, dependencies: true });
    expect(ids).toEqual(['A/association/B/x', 'A/dependency/D', 'A/inheritance/C']);
    expect(attributes('A')).toEqual([]);
  });

  it('draws nothing to or from what --public-only leaves out, and says nothing of it', async () => {
    const { ids, attributes, messages } = await run(
      'class B {} public class C {} public class A : B { public B x; C hidden; }',
      { publicOnly: true },
    );
    expect({ ids, messages }).toEqual({ ids: [], messages: [] });
    expect(attributes('A')).toEqual(['x']);
  });
});

describe('lookup of names', () => {
  const two = 'namespace One { class B {} } namespace Two { class B {} }';

  it.each([
    ['an enclosing type', 'class B {} class O { class B {} class A { B x; } }', 'O+B'],
    ['the type itself', 'class O { class B {} } class A { class B { } B x; }', 'A+B'],
    ['the namespace', 'class B {} namespace N { class B {} class A { B x; } }', 'N.B'],
    ['a parent namespace', 'namespace N { class B {} } namespace N.M { class A { B x; } }', 'N.B'],
    ['no namespace', 'class B {} namespace N { class A { B x; } }', 'B'],
    [
      'a part of the name',
      'namespace N.V { class B {} } namespace N.M { class A { V.B x; } }',
      'N.V.B',
    ],
    ['a nested type', 'class O { public class B {} } class A { O.B x; }', 'O+B'],
    ['a name from the root', 'class B {} namespace N { class B {} class A { global::B x; } }', 'B'],
  ])('finds a type through %s', async (_, source, to) => {
    const { diagram } = await run(source);
    expect(diagram.relations.map((r) => r.to)).toEqual([to]);
  });

  it.each([
    ['a using line', 'using Two;'],
    ['an alias of a type', 'using B = Two.B;'],
    ['an alias of a namespace', 'using B2 = Two; using Two;'],
    ['a using line of all files', 'global using Two;'],
  ])('finds a type through %s', async (_, using) => {
    const { diagram } = await run([`${using} class A { B x; }`, two]);
    expect(diagram.relations.map((r) => r.to)).toEqual(['Two.B']);
  });

  it('reads the using lines inside a namespace, and names relative to it', async () => {
    const { ids } = await run([
      'namespace N { using V; class A { B x; } }',
      'namespace N.V { class B {} }',
    ]);
    expect(ids).toEqual(['N.A/association/N.V.B/x']);
  });

  it('takes the using lines of a file for that file only, except global ones', async () => {
    const both = await run(['using Two;', 'class A { B x; }', two]);
    const global = await run(['global using Two;', 'class A { B x; }', two]);
    expect(both.ids).toEqual([]);
    expect(global.ids).toEqual(['A/association/Two.B/x']);
  });

  it('follows an alias of a collection, and of a namespace in a longer name', async () => {
    const { diagram } = await run([
      'using Bs = System.Collections.Generic.List<Two.B>; using V = Two;\nclass A { Bs x; V.B y; }',
      two,
    ]);
    expect(diagram.relations.map((r) => [r.to, r.multiplicity?.to])).toEqual([
      ['Two.B', '0..*'],
      ['Two.B', undefined],
    ]);
  });

  it('does not reach a namespace through a using line', async () => {
    const { ids } = await run(['using N; class A { V.B x; }', 'namespace N.V { class B {} }']);
    expect(ids).toEqual([]);
  });

  it('gives no relation and one warning for a name that fits several types', async () => {
    const { ids, messages, attributes } = await run([
      'using One; using Two; class A : B { B x; List<B> y; }',
      two,
    ]);
    expect(ids).toEqual([]);
    expect(attributes('A')).toEqual(['x', 'y']);
    expect(messages).toEqual([
      '"B" in "A" fits several types, so no relation is drawn for it: One.B, Two.B',
    ]);
  });
});

describe('dependencies', () => {
  const source = `
    class P {} class R {} class G {} class F {} class Base {} class Arg {} class Self {}
    class K {} class V {}
    interface I<T> {}
    class A : Base, I<Arg> {
      Dictionary<K, V> map;
      F field;
      A(P p) {}
      Task<R> M(List<G> g, F f, Base b, Arg a, A self, K k) => null;
    }`;

  it('are none without the option', async () => {
    const { ids } = await run(source);
    expect(ids.filter((id) => id.includes('/dependency/'))).toEqual([]);
  });

  it('lead once to each other type that only methods use', async () => {
    const { ids, errors } = await run(source, { dependencies: true });
    expect(ids.filter((id) => id.includes('/dependency/'))).toEqual([
      'A/dependency/G',
      'A/dependency/P',
      'A/dependency/R',
    ]);
    expect(errors).toEqual([]);
  });

  it('warn of a name that fits several types', async () => {
    const files = [
      'using One; using Two; class A { void M(B b) {} }',
      'namespace One { class B {} } namespace Two { class B {} }',
    ];
    expect((await run(files)).messages).toEqual([]);
    const { ids, messages } = await run(files, { dependencies: true });
    expect(ids).toEqual([]);
    expect(messages).toEqual([expect.stringContaining('"B" in "A" fits several types')]);
  });
});

describe('the samples', () => {
  it('have relations without a finding', async () => {
    const { diagram } = await importCode(
      csharpSamples,
      { name: 'Samples', dependencies: true },
      () => Promise.resolve(parser),
    );
    expect(new Set(diagram.relations.map((r) => r.kind))).toEqual(
      new Set(['association', 'dependency', 'inheritance', 'realization']),
    );
    const findings = validateClassDiagram(diagram).filter(({ severity }) => severity !== 'info');
    expect(findings).toEqual([]);
  });
});
