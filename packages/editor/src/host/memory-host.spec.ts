import { HOST_ABILITIES, HostExtensionToken, type HostAbility } from './host';
import { describeHostContract } from './host-contract';
import { MemoryHost } from './memory-host';

const withoutSession = HOST_ABILITIES.filter((ability) => ability !== 'document-session');

const profiles: Readonly<Record<string, readonly HostAbility[]>> = {
  'all file abilities': withoutSession,
  'document session': ['document-session', 'native-menu'],
  'no abilities': [],
};

for (const [profile, abilities] of Object.entries(profiles)) {
  describeHostContract(`MemoryHost, ${profile}`, abilities, () => {
    const host = new MemoryHost({ abilities });
    return {
      host,
      removeFile: (name) => host.removeFile(name),
      writeFile: host.writeFile.bind(host),
      readFile: host.readFile.bind(host),
      pickNext: host.pickNext.bind(host),
      cancelNextDialog: host.cancelNextDialog.bind(host),
      answerNext: host.answerNext.bind(host),
      failNextWrite: host.failNextWrite.bind(host),
      requestOpen: host.requestOpen.bind(host),
      pickNextFolder: host.pickNextFolder.bind(host),
      removeFolder: (name) => host.removeFolder(name),
      changeDocument: host.changeDocument.bind(host),
    };
  });
}

describe('MemoryHost', () => {
  const filters = [{ description: 'Diagrams', patterns: ['*.uml.yaml'] }];

  it('offers everything but the document session by default', () => {
    expect([...new MemoryHost().abilities]).toEqual(withoutSession);
  });

  it('reports a change on disk to the watcher of that file only', async () => {
    const host = new MemoryHost({ files: { a: '1', b: '1' } });
    host.pickNext('a');
    const [a] = (await host.open({ filters }))!;
    const changed = vi.fn<() => void>();
    host.watch(a!.ref, changed);
    host.writeFile('b', '2');
    expect(changed).not.toHaveBeenCalled();
    host.writeFile('a', '2');
    host.removeFile('a');
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('does not report its own save as a change on disk', async () => {
    const host = new MemoryHost();
    const ref = (await host.saveAs('a', '1'))!;
    const changed = vi.fn<() => void>();
    host.watch(ref, changed);
    await host.save(ref, '2');
    expect(changed).not.toHaveBeenCalled();
  });

  it('does not recreate a removed file on save', async () => {
    const host = new MemoryHost();
    const ref = (await host.saveAs('a', '1'))!;
    host.removeFile('a');
    await expect(host.save(ref, '2')).rejects.toMatchObject({ code: 'not-found' });
    expect(host.readFile('a')).toBeUndefined();
  });

  it('uses what was arranged for the next dialog or write once', async () => {
    const host = new MemoryHost();
    host.cancelNextDialog();
    await expect(host.saveAs('a', '1')).resolves.toBeNull();
    host.saveNextAs('b');
    host.failNextWrite();
    await expect(host.saveAs('a', '1')).rejects.toMatchObject({ code: 'other' });
    await expect(host.saveAs('a', '1')).resolves.toMatchObject({ name: 'a' });
  });

  it('keeps what the editor hands over', async () => {
    const host = new MemoryHost();
    const file = { name: 'a.svg', mediaType: 'image/svg+xml', content: '<svg/>' };
    const command = { id: 'save', label: 'Save', group: 'File', run: () => {} } as const;
    const question = { title: 'T', message: 'M', answers: [] };
    await host.exportFiles([file]);
    await host.copy({ text: 'x' });
    host.setCommands([command]);
    await host.confirm(question);
    expect(host.exported).toEqual([file]);
    expect(host.clipboard).toEqual({ text: 'x' });
    expect(host.commands).toEqual([command]);
    expect(host.questions).toEqual([question]);
  });

  it('keeps the bytes of a picture that came later', async () => {
    const host = new MemoryHost();

    await host.copy({ image: Promise.resolve(new Uint8Array([7])) });

    expect(host.clipboard).toEqual({ image: new Uint8Array([7]) });
  });

  it('says which limit cut a listing', async () => {
    const files = { 'p/a.uml.yaml': '', 'p/b.uml.yaml': '', 'p/x/y/c.uml.yaml': '' };
    const list = async (folderLimits: { depth?: number; entries?: number }) => {
      const host = new MemoryHost({ files, folderLimits });
      host.pickNextFolder('p');
      return host.listFolder((await host.openFolder())!, ['*.uml.yaml']);
    };

    await expect(list({ depth: 1 })).resolves.toMatchObject({ cut: { depth: 1 } });
    const short = await list({ entries: 1 });
    expect(short.cut).toEqual({ entries: 1 });
    expect(short.root.entries.map((entry) => entry.name)).toEqual(['a.uml.yaml']);
  });

  it('lists the last folder again in another window', async () => {
    const first = new MemoryHost({ files: { 'p/a.uml.yaml': '' } });
    first.pickNextFolder('p');
    await first.openFolder();

    const next = new MemoryHost({ windowOf: first });

    await expect(next.lastFolder()).resolves.toMatchObject({ name: 'p' });
  });

  it('gives the extensions a test provides', () => {
    const host = new MemoryHost();
    const token = new HostExtensionToken<number>('answer');
    host.provideExtension(token, 42);
    expect(host.extension(token)).toBe(42);
  });
});
