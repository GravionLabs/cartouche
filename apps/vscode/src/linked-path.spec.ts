import { type Entry, resolveLinkedPath } from './linked-path';

const ENTRIES: Record<string, Entry> = {
  '/ws/top.uml.yaml': 'file',
  '/ws/docs': 'folder',
  '/ws/docs/a.uml.yaml': 'file',
  '/ws/docs/b.uml.yaml': 'file',
  '/ws/docs/b.uml.json': 'file',
  '/ws/docs/notes.txt': 'file',
  '/ws/docs/Sub': 'folder',
  '/ws/docs/Sub/C.ER.YAML': 'file',
  '/ws/docs/folder.uml.yaml': 'folder',
  '/ws/docs/pipe.uml.yaml': 'other',
  '/ws/docs/link.uml.yaml': 'link',
  '/ws/linked': 'link',
  '/ws/linked/b.uml.yaml': 'file',
  '/secret.uml.yaml': 'file',
  '/ws-other/b.uml.yaml': 'file',
};

/** The path in `/ws/docs/a.uml.yaml`, in the workspace folder `/ws`, and what was looked at. */
async function open(path: string, folder = '/ws', document = '/ws/docs/a.uml.yaml') {
  const asked: string[] = [];
  const linked = { document, folder, path };
  const result = await resolveLinkedPath(linked, async (at) => {
    asked.push(at);
    return ENTRIES[at] ?? 'missing';
  }).catch((error: unknown) => error as { code: string; message: string });
  return { result, asked };
}

/** The same for a document that is in no workspace folder. */
const alone = (path: string) =>
  resolveLinkedPath(
    { document: '/ws/docs/a.uml.yaml', folder: undefined, path },
    async (at) => ENTRIES[at] ?? 'missing',
  );

describe('resolveLinkedPath', () => {
  it.each([
    ['b.uml.yaml', '/ws/docs/b.uml.yaml'],
    ['./Sub//C.ER.YAML', '/ws/docs/Sub/C.ER.YAML'],
    ['Sub/../b.uml.yaml', '/ws/docs/b.uml.yaml'],
    ['../top.uml.yaml', '/ws/top.uml.yaml'],
    ['a.uml.yaml', '/ws/docs/a.uml.yaml'],
  ])('finds %s from the folder of the document, inside the workspace folder', async (path, to) => {
    expect((await open(path)).result).toBe(to);
  });

  it.each([
    ['', 'The path is empty.'],
    ['/ws/docs/b.uml.yaml', 'The path is not relative.'],
    ['file:b.uml.yaml', 'The path is not relative.'],
    ['https://x.test/b.uml.yaml', 'The path is not relative.'],
    ['C:\\b.uml.yaml', 'The path is not relative.'],
    ['\\\\host\\share\\b.uml.yaml', 'The path is not relative.'],
    ['..\\..\\secret.uml.yaml', 'The path has a "\\"; folders are separated by "/".'],
    ['../../secret.uml.yaml', 'The path leads out of the folder.'],
    ['../../ws/docs/b.uml.yaml', 'The path leads out of the folder.'],
    ['../../ws-other/b.uml.yaml', 'The path leads out of the folder.'],
    ['Sub/.. /.. /b.uml.yaml', 'The path has a folder without a name.'],
    ['.../b.uml.yaml', 'The path has a folder without a name.'],
    ['notes.txt', 'The file does not have the ending of a diagram in YAML.'],
    ['b.uml.json', 'The file does not have the ending of a diagram in YAML.'],
    ['..', 'The file does not have the ending of a diagram in YAML.'],
  ])('refuses %j, and looks at no file for it', async (path, message) => {
    const { result, asked } = await open(path);

    expect(result).toMatchObject({ code: 'denied', message });
    expect(asked).toEqual([]);
  });

  it('refuses what is no file', async () => {
    for (const path of ['folder.uml.yaml', 'pipe.uml.yaml']) {
      expect((await open(path)).result).toMatchObject({
        code: 'denied',
        message: 'It is not a file.',
      });
    }
  });

  it('refuses a symbolic link, and looks at nothing behind one', async () => {
    const refused = { code: 'denied', message: 'The path leads through a symbolic link.' };

    expect((await open('link.uml.yaml')).result).toMatchObject(refused);
    const { result, asked } = await open('../linked/b.uml.yaml');
    expect(result).toMatchObject(refused);
    expect(asked).toEqual(['/ws/linked']);
    // Also when the document itself was opened through it.
    expect((await open('b.uml.yaml', '/ws', '/ws/linked/a.uml.yaml')).result).toMatchObject(
      refused,
    );
  });

  it('says when the file or a folder on the way is missing', async () => {
    for (const path of ['gone.uml.yaml', 'gone/b.uml.yaml']) {
      expect((await open(path)).result).toMatchObject({
        code: 'not-found',
        message: 'There is no such file.',
      });
    }
  });

  it('reaches only the folder of the document and below without a workspace folder', async () => {
    await expect(alone('b.uml.yaml')).resolves.toBe('/ws/docs/b.uml.yaml');
    await expect(alone('Sub/C.ER.YAML')).resolves.toBe('/ws/docs/Sub/C.ER.YAML');
    await expect(alone('../top.uml.yaml')).rejects.toMatchObject({ code: 'denied' });
  });

  it('takes no folder for the limit that does not hold the document', async () => {
    expect((await open('../top.uml.yaml', '/w')).result).toMatchObject({ code: 'denied' });
  });

  it('finds the workspace folder in a path of other case, as a drive letter may have', async () => {
    expect((await open('../top.uml.yaml', '/WS')).result).toBe('/ws/top.uml.yaml');
  });

  it('may use the whole disk when that is the workspace folder', async () => {
    expect((await open('../../secret.uml.yaml', '/')).result).toBe('/secret.uml.yaml');
  });
});
