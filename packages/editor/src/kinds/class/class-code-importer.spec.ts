/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createParser, type LoadParser } from '@gravionlabs/cartouche-code';
import { ChunkError } from '../../documents/load-reader';
import { classCodeImporter } from './class-code-importer';

// The tests run in the folder of the package.
const bytes = (path: string) =>
  new Uint8Array(readFileSync(resolve(process.cwd(), 'node_modules', path)));
const parser: LoadParser = ({ grammar }) =>
  createParser({
    grammar: bytes(`tree-sitter-c-sharp/${grammar}`),
    runtime: bytes('web-tree-sitter/web-tree-sitter.wasm'),
  });

const file = (name: string, content: string) => ({ name, content });
/** One type, and as many delegates, each of which is a warning on a line of its own. */
const withWarnings = (count: number) =>
  file('Order.cs', ['class Order {}', ...delegates(count)].join('\n'));
const delegates = (count: number) =>
  Array.from({ length: count }, (_, at) => `delegate void Changed${at}();`);

describe('classCodeImporter', () => {
  it('makes one diagram of all files, named after the first', async () => {
    const { model, notes } = await classCodeImporter(parser).import([
      file('Shop.Order.cs', 'namespace Shop; public class Order { public Line[] Lines; int id; }'),
      file('Line.cs', 'namespace Shop; public class Line {}'),
    ]);

    expect(model).toMatchObject({
      name: 'Shop.Order',
      packages: [{ name: 'Shop' }],
      classes: [
        { id: 'Shop.Line' },
        { id: 'Shop.Order', attributes: [{ visibility: '-', name: 'id', type: 'int' }] },
      ],
      relations: [{ kind: 'association', from: 'Shop.Order', to: 'Shop.Line', label: 'Lines' }],
    });
    expect(notes).toEqual([]);
  });

  it('says each warning with file and line', async () => {
    const { notes } = await classCodeImporter(parser).import([withWarnings(2)]);

    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^Order\.cs:2: .*Changed0.*[^.]\.$/);
    expect(notes[1]).toMatch(/^Order\.cs:3: .*Changed1.*[^.]\.$/);
  });

  it.each([
    [20, 20, /^Order\.cs:21: /],
    [21, 21, /^There is 1 more warning\.$/],
    [25, 21, /^There are 5 more warnings\.$/],
  ])('of %i warnings gives %i notes', async (warnings, count, last) => {
    const { notes } = await classCodeImporter(parser).import([withWarnings(warnings)]);

    expect(notes).toHaveLength(count);
    expect(notes[19]).toMatch(/^Order\.cs:21: /);
    expect(notes.at(-1)).toMatch(last);
  });

  it('refuses files without a type, and says what was left out of them', async () => {
    const importer = classCodeImporter(parser);

    await expect(importer.import([file('Empty.cs', '')])).rejects.toThrow(/^No type was found\.$/);
    await expect(importer.import([file('Only.cs', delegates(1)[0]!)])).rejects.toThrow(
      /^No type was found\. Only\.cs:1: .*Changed0/,
    );
  });

  it('refuses more types than a diagram takes, without the option that only the command has', async () => {
    const types = Array.from({ length: 201 }, (_, at) => `class C${at} {}`).join('\n');

    await expect(classCodeImporter(parser).import([file('Many.cs', types)])).rejects.toThrow(
      /^The files declare 201 types, and a diagram takes at most 200\. Choose fewer files\.$/,
    );
  });

  it('can be tried again after a failed load, and loads the parser once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const load = vi.fn<LoadParser>(parser).mockRejectedValueOnce(new Error('offline'));
    const importer = classCodeImporter(load);
    const files = [file('Order.cs', 'class Order {}')];

    // The shell offers "Try again" for this error.
    await expect(importer.import(files)).rejects.toBeInstanceOf(ChunkError);
    for (const _ of [1, 2]) {
      expect((await importer.import(files)).model.classes).toHaveLength(1);
    }
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('fetches the parser from the address of the page, and a missing file is a failed load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const base = document.head.appendChild(document.createElement('base'));
    base.href = '/cartouche/';
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: URL) => {
      asked.push(url.pathname);
      return new Response('', { status: 404 });
    });
    try {
      await expect(
        classCodeImporter().import([file('Order.cs', 'class Order {}')]),
      ).rejects.toBeInstanceOf(ChunkError);
    } finally {
      vi.unstubAllGlobals();
      base.remove();
    }

    expect(asked.sort()).toEqual([
      '/cartouche/wasm/tree-sitter-c_sharp.wasm',
      '/cartouche/wasm/web-tree-sitter.wasm',
    ]);
  });
});
