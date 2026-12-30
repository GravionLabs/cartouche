import { serializeClassDiagram, validateClassDiagram } from '@gravionlabs/cartouche-uml';
import { describe, expect, it, vi } from 'vitest';
import { TooManyTypesError } from './class-diagram';
import { type CodeFile, importCode, type ImportedCode, type LoadParser } from './import';
import { loadTestParser } from './testing-parser';
import { csharpSamples } from './testing-samples';

const run = (files: readonly CodeFile[], maxTypes?: number): Promise<ImportedCode> =>
  importCode(files, { name: 'Shop', maxTypes }, loadTestParser);
const cs = (content: string, path = 'a.cs'): CodeFile => ({ path, content });
const ids = ({ diagram }: ImportedCode): string[] => diagram.classes.map(({ id }) => id);
const SYNTAX_ERROR = 'Syntax error: what is around it may be missing from the diagram';

describe('importCode with the sample files', () => {
  it('reads their types and namespaces', async () => {
    const { diagram, warnings } = await run(csharpSamples);
    expect(diagram.packages.map(({ name }) => name)).toEqual([
      'Shop',
      'Shop.Broken',
      'Shop.Members',
      'Shop.Orders',
      'Shop.Values',
    ]);
    expect(
      diagram.classes.map(({ id, name, stereotype, abstract }) =>
        [id, name, stereotype, abstract && 'abstract'].filter(Boolean).join(' | '),
      ),
    ).toEqual([
      'Program | Program',
      'Shop.Broken.After | After',
      'Shop.Broken.Before | Before',
      'Shop.Broken.Middle | Middle',
      'Shop.Entity~1 | Entity<TId> | abstract',
      'Shop.Members.Entry | Entry | record',
      'Shop.Members.IStore~1 | IStore<T> | interface',
      'Shop.Members.Store~1 | Store<T> | abstract',
      'Shop.Orders.IPriced | IPriced | interface',
      'Shop.Orders.Invoice | Invoice',
      'Shop.Orders.Order | Order | abstract',
      'Shop.Orders.Order+Discount | Order.Discount',
      'Shop.Orders.Order+Line | Order.Line',
      'Shop.Orders.Order+Line+Key | Order.Line.Key | struct',
      'Shop.Orders.OrderStatus | OrderStatus | enumeration',
      'Shop.Page | Page',
      'Shop.Page~1 | Page<T>',
      'Shop.Values.Money | Money | record',
      'Shop.Values.Percent | Percent | record struct',
      'Shop.Values.Weight | Weight | struct',
    ]);
    expect(diagram.classes.find(({ name }) => name === 'OrderStatus')?.values).toEqual([
      'Draft',
      'New',
      'Parked',
      'default',
      'Shipped',
    ]);
    expect(warnings).toEqual([
      { path: 'Broken.cs', line: 7, message: SYNTAX_ERROR },
      {
        path: 'Members.cs',
        line: 10,
        message: '3 operators, indexers or finalizers of "Store<T>" are left out',
      },
      {
        path: 'Order.Pricing.cs',
        line: 7,
        message: 'The delegate "Repriced" is left out: a class diagram has no place for it',
      },
    ]);
    expect(validateClassDiagram(diagram)).toEqual([]);
  });

  it('gives the same bytes and warnings for any order of the files', async () => {
    const files = [...csharpSamples, cs('class Page {}\nclass Program {}', 'Twice.cs')];
    const forward = await run(files);
    const backward = await run([...files].reverse());
    expect(serializeClassDiagram(backward.diagram)).toBe(serializeClassDiagram(forward.diagram));
    expect(backward.warnings).toEqual(forward.warnings);
    expect(forward.warnings).toContainEqual({
      path: 'Twice.cs',
      line: 2,
      message:
        'A second type "Program" is left out: Twice.cs:2 is no part of the one in Shared.cs:26',
    });
  });

  it('keeps every element as it is when a type is added', async () => {
    const before = await run(csharpSamples);
    const after = await run([...csharpSamples, cs('namespace Shop; class Page<T, U> {}', '0.cs')]);
    expect(ids(after)).toHaveLength(ids(before).length + 1);
    expect(after.diagram.classes).toEqual(expect.arrayContaining([...before.diagram.classes]));
    expect(after.diagram.packages).toEqual(before.diagram.packages);
  });
});

describe('importCode', () => {
  it('awaits beforeFile before each file and ends with what it throws', async () => {
    const files = [
      { path: 'a.cs', content: 'class A {}' },
      { path: 'b.cs', content: 'class B {}' },
    ];
    let count = 0;
    const beforeFile = async () => {
      if (++count === 2) throw new Error('stop');
    };
    await expect(importCode(files, { name: 'x', beforeFile }, loadTestParser)).rejects.toThrow(
      'stop',
    );
    expect(count).toBe(2);
  });

  it('reads every branch of a condition, also of one in another', async () => {
    const result = await run([
      cs(`#if A
class A1 {}
  #if B
class B1 {}
  #elif C
class B2 {}
  #  else // neither
class B3 {}
  #endif
#elif D
class A2 {}
#else
class A3 {}
#endif
class Z { string s = @"
#else
"; }`),
    ]);
    expect(ids(result)).toEqual(['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'Z']);
    expect(result.warnings).toEqual([]);
  });

  it('keeps the lines in every branch', async () => {
    const { warnings } = await run([
      cs('#if A\r\nclass A {}\r\n#else\r\nclass B {}\r\ndelegate void D();\r\n#endif'),
    ]);
    expect(warnings).toMatchObject([{ line: 5 }]);
  });

  it('warns when a condition has too many branches', async () => {
    const branches = Array.from({ length: 40 }, (_, i) => `#elif X${i}\nclass C${i} {}\n`);
    const result = await run([cs(`#if X\n${branches.join('')}#endif`)]);
    expect(ids(result)).toHaveLength(31);
    expect(result.warnings).toEqual([
      {
        path: 'a.cs',
        line: 64,
        message: 'The conditions have more than 32 branches: the rest of them is left out',
      },
    ]);
  });

  it('leaves out a file above 2 MB and one of another language, and reads the rest', async () => {
    // Two bytes for each letter: the size counts, not the length.
    const large = `class Large {} //${'é'.repeat(1_000_000)}`;
    const result = await run([cs(large, 'large.cs'), cs('x', 'a.txt'), cs('class B {}', 'B.CS')]);
    expect(ids(result)).toEqual(['B']);
    expect(result.warnings).toEqual([
      {
        path: 'a.txt',
        line: 1,
        message: 'The file is left out: its language is not one that is read',
      },
      { path: 'large.cs', line: 1, message: 'The file is left out: it is larger than 2 MB' },
    ]);
  });

  it('goes on with the next file when the parser gives up', async () => {
    // How deep code must be nested for that depends on the stack of the machine.
    const load: LoadParser = async (language) => {
      const parser = await loadTestParser(language);
      return {
        parse(source, read) {
          if (source.includes('class A')) throw new RangeError('Maximum call stack size exceeded');
          return parser.parse(source, read);
        },
      };
    };
    const files = [cs('class A {}'), cs('class B {}', 'b.cs')];
    const result = await importCode(files, { name: 'Shop' }, load);
    expect(ids(result)).toEqual(['B']);
    expect(result.warnings).toEqual([
      {
        path: 'a.cs',
        line: 1,
        message: 'The file or a part of it is left out: the parser cannot read it',
      },
    ]);
  });

  it('takes 200 types unless the limit is raised', async () => {
    const types = (count: number): CodeFile[] => [
      cs(Array.from({ length: count }, (_, i) => `class C${i} {}`).join('\n')),
    ];
    expect(ids(await run(types(200)))).toHaveLength(200);
    await expect(run(types(201))).rejects.toThrow(TooManyTypesError);
    await expect(run(types(201))).rejects.toThrow('The files declare 201 types');
    expect(ids(await run(types(201), 201))).toHaveLength(201);
  });

  it('loads the parser once, for the first file that is read', async () => {
    const load = vi.fn<LoadParser>(loadTestParser);
    const files = [cs('x', 'a.txt'), cs(' '.repeat(2_000_001))];
    const { diagram } = await importCode(files, { name: 'Empty' }, load);
    expect(diagram).toMatchObject({ name: 'Empty', packages: [], classes: [], relations: [] });
    expect(load).not.toHaveBeenCalled();

    await importCode([cs('class A {}'), cs('class B {}', 'b.cs')], { name: 'Two' }, load);
    expect(load).toHaveBeenCalledOnce();
  });

  it('fails when the parser cannot be loaded', async () => {
    const load = (): Promise<never> => Promise.reject(new Error('no WebAssembly'));
    await expect(importCode([cs('')], { name: 'x' }, load)).rejects.toThrow('no WebAssembly');
  });
});
