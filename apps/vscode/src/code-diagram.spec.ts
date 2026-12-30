import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createParser, type FolderEntry, type LoadParser } from '@gravionlabs/cartouche-code';
import { type CodeFiles, diagramFromSelection, diagramName, type Selected } from './code-diagram';

const require = createRequire(import.meta.url);
const loadParser: LoadParser = ({ grammar }) =>
  createParser({ grammar: readFileSync(require.resolve(`tree-sitter-c-sharp/${grammar}`)) });

/** A file system of paths and their texts; a text of `null` cannot be read. */
function fileSystem(texts: Record<string, string | null>) {
  const read: string[] = [];
  const files: CodeFiles = {
    async list(folder) {
      const entries = new Map<string, FolderEntry>();
      for (const path of Object.keys(texts)) {
        if (!path.startsWith(`${folder}/`)) continue;
        const [name, ...rest] = path.slice(folder.length + 1).split('/') as [string, ...string[]];
        const entry = { name, path: `${folder}/${name}`, symbolicLink: false };
        entries.set(name, { ...entry, directory: rest.length > 0 });
      }
      return [...entries.values()];
    },
    async read(path) {
      read.push(path);
      const text = texts[path];
      if (typeof text !== 'string') throw new Error(`cannot read ${path}`);
      return new TextEncoder().encode(text);
    },
  };
  return { files, read };
}

const folder = (path: string): Selected => ({
  path,
  name: path.split('/').pop()!,
  directory: true,
});
const file = (path: string): Selected => ({ ...folder(path), directory: false });

const shop = {
  '/shop/Order.cs': '\uFEFFpublic class Order {}',
  '/shop/lines/Line.cs': 'public class Line {}',
  '/shop/bin/Built.cs': 'public class Built {}',
  '/shop/readme.md': '# shop',
};

describe('diagramFromSelection', () => {
  it('reads the C# files below a folder and names the diagram after it', async () => {
    const { files, read } = fileSystem(shop);
    const result = await diagramFromSelection([folder('/shop')], files, loadParser);
    expect(read).toEqual(['/shop/Order.cs', '/shop/lines/Line.cs']);
    expect(result).toMatchObject({ name: 'shop', warnings: [] });
    expect(result.yaml).toContain('name: shop\n');
    expect(result.yaml).toContain('name: Order');
    expect(result.yaml).toContain('name: Line');
    expect(result.yaml).not.toContain('Built');
  });

  it('reads the chosen files only and names the diagram after the first', async () => {
    const { files, read } = fileSystem(shop);
    const selection = [file('/shop/lines/Line.cs'), file('/shop/Order.cs')];
    const result = await diagramFromSelection(selection, files, loadParser);
    expect(read).toEqual(['/shop/lines/Line.cs', '/shop/Order.cs']);
    expect(result.name).toBe('Line');
  });

  it('reads a file once that is chosen and lies in a chosen folder', async () => {
    const { files, read } = fileSystem(shop);
    const selection = [folder('/shop'), file('/shop/Order.cs')];
    const result = await diagramFromSelection(selection, files, loadParser);
    expect(read).toEqual(['/shop/Order.cs', '/shop/lines/Line.cs']);
    expect(result.warnings).toEqual([]);
  });

  it('gives warnings with path and line, also for a file it cannot read', async () => {
    const { files } = fileSystem({
      '/app/A.cs': 'public class A {}\npublic delegate void Changed();',
      '/app/B.cs': null,
    });
    const result = await diagramFromSelection([folder('/app')], files, loadParser);
    expect(result.warnings).toEqual([
      '/app/B.cs:1: The file is left out: it cannot be read',
      expect.stringMatching(/^\/app\/A\.cs:2: /),
    ]);
    expect(result.yaml).toBeDefined();
  });

  it('fails when a chosen file cannot be read', async () => {
    const { files } = fileSystem({ '/app/B.cs': null });
    await expect(diagramFromSelection([file('/app/B.cs')], files, loadParser)).rejects.toThrow(
      'cannot read /app/B.cs',
    );
  });

  it.each([
    ['no file at all', {}],
    ['no type', { '/app/A.cs': 'using System;' }],
  ])('says that no type was found: %s', async (_, texts) => {
    const { files } = fileSystem(texts);
    const result = await diagramFromSelection([folder('/app')], files, loadParser);
    expect(result).toMatchObject({ problem: 'No type was found in the C# code.' });
    expect(result.yaml).toBeUndefined();
  });

  it('says how many types there are when they are too many', async () => {
    const classes = Array.from({ length: 201 }, (_, index) => `class C${index} {}`).join('\n');
    const { files } = fileSystem({ '/app/A.cs': classes });
    const result = await diagramFromSelection([folder('/app')], files, loadParser);
    expect(result).toMatchObject({ problem: expect.stringMatching(/201.*Choose fewer/s) });
    expect(result.yaml).toBeUndefined();
  });

  it.each([0, 1, 3])('ends at checkpoint %i with what it throws', async (at) => {
    const { files } = fileSystem(shop);
    let count = 0;
    const checkpoint = async () => {
      if (count++ === at) throw new Error('stop');
    };
    await expect(
      diagramFromSelection([folder('/shop')], files, loadParser, checkpoint),
    ).rejects.toThrow('stop');
  });
});

describe('diagramName', () => {
  it.each([
    [folder('/x/Shop.Api'), 'Shop.Api'],
    [file('/x/Order.Lines.cs'), 'Order.Lines'],
    [folder('/x/'), 'Code'],
  ])('of %o is %s', (selected, name) => {
    expect(diagramName(selected)).toBe(name);
  });
});
