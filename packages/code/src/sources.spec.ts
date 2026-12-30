import { describe, expect, it } from 'vitest';
import { findSources, type FolderEntry, type ListFolder } from './sources';

/** A folder tree: a name with a trailing `/` is a folder, one with a trailing `@` a symbolic link. */
function listed(tree: Record<string, readonly string[]>): ListFolder {
  return async (folder) => {
    const names = tree[folder];
    if (!names) throw new Error(`Cannot list ${folder}`);
    return names.map((entry): FolderEntry => {
      const name = entry.replace(/[/@]+$/, '');
      return {
        name,
        path: `${folder}/${name}`,
        directory: entry.includes('/'),
        symbolicLink: entry.endsWith('@'),
      };
    });
  };
}

describe('findSources', () => {
  it('takes the C# files of a folder before those of its subfolders, each sorted by code units', async () => {
    const list = listed({
      src: ['b.cs', 'sub/', 'a.cs', 'B.CS', 'readme.md'],
      'src/sub': ['c.cs'],
    });

    expect(await findSources(['src'], list)).toEqual({
      paths: ['src/B.CS', 'src/a.cs', 'src/b.cs', 'src/sub/c.cs'],
      warnings: [],
    });
  });

  it('leaves out build output, dependencies, hidden folders, generated code and symbolic links', async () => {
    const list = listed({
      src: [
        'bin/',
        'Obj/',
        'node_modules/',
        '.git/',
        'link/@',
        'Linked.cs@',
        'Model.g.cs',
        'Form.Designer.cs',
        'Kept.cs',
      ],
    });

    // Listing one of the skipped folders would fail and give a warning.
    expect(await findSources(['src'], list)).toEqual({ paths: ['src/Kept.cs'], warnings: [] });
  });

  it('reads a folder that is given, however it is named', async () => {
    const list = listed({ bin: ['A.cs'] });

    expect((await findSources(['bin'], list)).paths).toEqual(['bin/A.cs']);
  });

  it('takes each file once when a folder is given with one of its subfolders', async () => {
    const list = listed({ src: ['sub/'], 'src/sub': ['A.cs'] });

    expect(await findSources(['src', 'src/sub'], list, 1)).toEqual({
      paths: ['src/sub/A.cs'],
      warnings: [],
    });
  });

  it('stops at the limit, over all folders, with one warning that names it', async () => {
    const list = listed({ one: ['a.cs', 'b.cs'], two: ['c.cs', 'd.cs'], three: ['e.cs'] });

    expect(await findSources(['one', 'two', 'three'], list, 3)).toEqual({
      paths: ['one/a.cs', 'one/b.cs', 'two/c.cs'],
      warnings: [
        {
          path: 'two',
          line: 1,
          message: 'The walk stops at the limit of 3 files; the other files are left out',
        },
      ],
    });
  });

  it('takes 2,000 files without a warning and not one more', async () => {
    const names = Array.from({ length: 2001 }, (_, i) => `F${String(i).padStart(4, '0')}.cs`);

    const full = await findSources(['src'], listed({ src: names.slice(1) }));
    const over = await findSources(['src'], listed({ src: names }));

    expect([full.paths.length, full.warnings]).toEqual([2000, []]);
    expect(over.paths).toHaveLength(2000);
    expect(over.warnings.map(({ message }) => message)).toEqual([
      'The walk stops at the limit of 2000 files; the other files are left out',
    ]);
  });

  it('names a subfolder that cannot be listed and reads the rest', async () => {
    const list = listed({ src: ['closed/', 'A.cs'] });

    expect(await findSources(['src'], list)).toEqual({
      paths: ['src/A.cs'],
      warnings: [
        { path: 'src/closed', line: 1, message: 'The folder is left out: it cannot be read' },
      ],
    });
  });

  it('throws when a given folder cannot be listed', async () => {
    await expect(findSources(['gone'], listed({}))).rejects.toThrow('Cannot list gone');
  });
});
